# Quick 261209-mow: Port Oolite's escort release at docking - Research

**Researched:** 2026-12-09
**Domain:** priority AI docking behaviour, engine `dockEscorts`, group/owner membership, the D-01 docking stand-in
**Confidence:** HIGH. Oolite source and the recorded oracle fixture agree. Wegolite source was read directly, because the codebase-memory index dates from 2026-12-08 and `check_index_coverage` reports `metadata_changed` for the files used.

<user_constraints>
## User Constraints

There is no CONTEXT.md; this is a quick task. Owner decision of 2026-12-09, as given in the brief:
- Port the release now, before Phase 25 closes: a docking mother releases its escorts (`dockEscorts`) when it gets `APPROACH_COORDINATES` with `docking_stage >= 2`. This restores the FIDELITY E-265 "escort release on clearance" cut, so escorts dock on their own instead of waiting at the station mouth.
- The diagnosis's proposal (port the clause, add an engine `dockEscorts` to the ship control, post `escortDock` with a delay of i x 3 + 1.5 s, amend E-265, pin it with a scenario) had to be verified, not taken as given. **Its delay part is wrong for JS-AI escorts; see Finding 1.**
</user_constraints>

## Project Constraints (from AGENTS.md / CLAUDE.local.md)
- Tests run in Docker only: `docker compose run --rm test npx vitest run <file>`, plus `lint` and `typecheck`. Scratch reproductions go under `/tmp` and are mounted with `-v /tmp/<dir>:/scratch`.
- `src/sim/` stays pure and deterministic: no Three.js, no DOM. Generated content is never edited by hand.
- Fidelity rule: Oolite is the default, and every divergence gets a FIDELITY row and a Key Decisions entry. Record the reversal of the E-265 cut in PROJECT.md, row "NPC docking stand-in (Phase 23, D-01)".
- Group membership has one writer, `addGroupMember` (`tests/guards/group-membership.test.ts`).
- AGENTS.md requires `npm run test:acceptance` to be rerun on the remote machine after a change under `src/sim/world/**`, and `control-impl.ts` is under it. The collisions variant is only required for combat or avoidance code; it is optional here but recommended (see Validation).
- Add a CHANGELOG `## [Unreleased]` entry: escorts now dock on their own once their mother is cleared.
- Gate: these are `src/sim` logic changes, so `test`, `lint` and `typecheck` are enough. Twin hashes must be re-checked; re-pinning is allowed under the standing approval if the cause is measured and Node equals the browser.

## Summary

In Oolite, `behaviourDockWithStation` calls `this.ship.dockEscorts()` on an `APPROACH_COORDINATES` answer whose `docking_stage >= 2`, but only while `escortGroup.count > 1`. It falls through to `performFlyToRangeFromDestination` afterwards. Because `dockEscorts` drops the escort group, the clause fires once.

`dockEscorts` walks a copy of the escort array:
- For each escort, the delay is `i++ * 3.0 + 1.5`.
- It calls `setGroup:nil` if the escort's group is the escort group, and `setOwner:escort` if the escort's owner is the mother.
- It calls `setTargetStation:` on the mother's station target.
- For a JS-AI escort it skips the legacy branch and calls `doScriptEvent("escortDock", delay)`.
- Then `_escortGroup = nil`.

`doScriptEvent` is synchronous. The JS handler `responseComponent_escort_escortDock` **ignores the delay** and only calls `reconsiderNow()`. The recorded oracle fixture `escort/escort-dock` confirms this: both escorts get the same wake (2.875) from the nested `escortDock` events carrying 1.5 and 4.5, and both re-think in the same tick.

Wegolite's stand-in gives `APPROACH_COORDINATES` only with stages 4..9, so `dockingStage >= 2` holds on every such answer. A literal port fires on the mother's first listed on-axis answer. That is typically when the mother reaches the 10 km `APPROACH` range or the 5 km `BACK_OFF` range, well outside the 1000 m + radii ring. Oolite fires later, when the mother reaches its stage-1 holding point about 3 km out.

**Primary recommendation:** Port the clause literally (`dockingStage >= 2`; the oracle replay needs it). Add `ShipControl.dockEscorts(id)`, which:
- walks a copy of `escortsOf(world, mother)`;
- calls `addGroupMember(world, NO_ENTITY, escort)` when the escort is in the mother's group;
- clears a leftover `ownerId === mother`;
- posts `escortDock` with `n = i * 3 + 1.5`.

Add no timed queue and no new field. Amend E-265 to record the earlier release timing, which the stand-in's missing holding lanes cause.

## Architectural Responsibility Map
| Capability | Primary tier | Secondary | Rationale |
|---|---|---|---|
| Release clause (`APPROACH_COORDINATES` and stage >= 2 and escorts > 1) | AI (`src/sim/ai/priority/behaviours.ts`) | — | Oolite JS `behaviourDockWithStation` |
| `dockEscorts` (group/owner clear, events) | World engine (`src/sim/world/*`, through `control-impl.ts`) | `group-members.ts` | Oolite engine `ShipEntity.m`; the one group writer |
| Escort reaction | AI response `escortEscortDock` (already ported) | engine reconsider timer | `oolite-priorityai.js:6081-6084` |

## Findings

### 1. Oolite's exact behaviour [VERIFIED: read this session]
- **The clause**, quoted verbatim from `Resources/Scripts/oolite-priorityai.js:2995-3008`:
  ```js
  case "APPROACH_COORDINATES":
      if (this.ship.escortGroup && this.ship.escortGroup.count > 1)
      {   // docking clearance has been granted - can now release escorts
          if (this.ship.dockingInstructions.docking_stage >= 2)
          {   this.communicate("oolite_dockEscorts",{},3);
              this.ship.dockEscorts(); } }
      // and fall through
  case "APPROACH":
  case "BACK_OFF":
      this.ship.performFlyToRangeFromDestination();
  ```
  - It runs on every think of the behaviour. It fires once, because after the release the `escortGroup` getter recreates an empty group of count 1 (`ShipEntity.m:5991-5999`).
  - `oolite_dockEscorts` has no comms template anywhere in Resources (the only hits are the call itself and `whitelist.plist`), so the `communicate` is a no-op. The oracle records `"sent": false`.
- **`dockEscorts`**, quoted verbatim from `src/Core/Entities/ShipEntity.m:12104-12136`:
  - Its guard is `if (![self hasEscorts]) return;`, where `hasEscorts` is count > 1 (`:6028-6033`).
  - It iterates `foreach (escort, [self escortArray])`, a copy that excludes self (`:6035-6047`, "works on escortArray ... because escorts may be mutated").
  - Per escort: `float delay = i++ * 3.0 + 1.5;`, then `if ([escort group] == escortGroup) [escort setGroup:nil];`, then `if ([escort owner] == self) [escort setOwner:escort];`, then `if (target && [target isStation]) [escort setTargetStation:target];`.
  - The legacy branch is guarded by `if (![escort hasNewAI])` and does `setAITo:@"dockingAI.plist"` and `setState:@"ABORT" afterDelay:delay + 0.25`. It is the only user of the delay.
  - Then `[escort doScriptEvent:OOJSID("escortDock") withArgument:[NSNumber numberWithFloat:delay]];`.
  - Finally `[_escortGroup release]; _escortGroup = nil;`.
- **Delivery:** `doScriptEvent` calls the ship script, then `aiScript`, synchronously (`ShipEntity.m:12837-12842`).
- **The escort's handler:** `responseComponent_escort_escortDock = function() { this.reconsiderNow(); }` (`:6081-6084`). It is reached only from the `responsesAddEscort` set (`:4935-4939`), which `behaviourEscortMothership` (`:3130-3140`) and `behaviourRejoinMothership` (`:3476-3481`) apply.
  - `reconsiderNow` waits `0.1 + (10 - accuracy) / 10` s (`:459-465`).
  - An escort in another behaviour (fighting) ignores the event and re-evaluates at its normal reconsider.
- **The escort's next think** (`Resources/AIs/oolite-escortAI.js`):
  - `conditionIsEscorting` is false, because it needs `ship.group.leader` and leader escort-group membership (`oolite-priorityai.js:2645-2668`).
  - So the escort falls to `conditionFriendlyStationNearby`, then `behaviourDockWithStation` with reconsider 30. Without the release, it waits for its `reconsider: 60` instead. That is the leaderless window seen in the soak death.
- **Oracle proof:** `tests/oracles/ai/fixtures/escort/escort-dock.json`, tick 273.
  - The mother's request returns `"ai_message": "APPROACH_COORDINATES" ... "docking_stage": 2`.
  - Then comes the comms with `sent:false`, then the events `{"args":[1.5],"depth":1,"from":1,"name":"escortDock","to":2}` and `{"args":[4.5],...,"to":3}`.
  - Each escort eval sets `AIScriptWakeTime 2.875`; the values are identical, so the delay is ignored.
  - Both escorts then think at tick 346 and request docking.

### 2. Wegolite's stand-in mapping [VERIFIED: read this session]
- `src/sim/world/control.ts:45` declares `readonly aiMessage: "APPROACH" | "BACK_OFF" | "APPROACH_COORDINATES";`. Line 54 reads `/** \`docking_stage\`: -1 for a pre-queue answer, 4 to 9 on the slot axis. */`.
- `src/sim/world/departure.ts`:
  - `:214`: `export const PRE_QUEUE_DOCKING_STAGE = -1;`
  - `:237-244`: `ON_AXIS_STAGES`, with `{ dockingStage: 4, distance: 9, speed: 128, range: 6, ... }` through `{ dockingStage: 9, distance: -1, ... }`.
  - `:247`: `const FIRST_STAGE = 4;`.
- The stand-in drops Oolite's holding lanes i = 6..8, which are stages 1-3 (`docking_stage = corridor_count - i`, `DockEntity.m:493`). So **every Wegolite `APPROACH_COORDINATES` has stage >= 4**, and the literal `>= 2` is true for all of them.
- **When the first one comes** (`stationAnswer`, `departure.ts:376-472`):
  - A ship with code 0 or `UNLISTED` gets a pre-queue answer: `APPROACH` beyond 12.5 km, the side point from behind, or `BACK_OFF` inside `1000 + stationRadius + shipRadius`. It is then listed (`LISTED_PRE_QUEUE` = -4).
  - The **next** request skips the pre-queue checks and answers stage 4, "not there yet", at 9 x 250 m on the axis.
  - The mother re-asks when the docking `shipAchievedDesiredRange` fires (`oolite-priorityai.js:6048-6058`, ported) or after 30 s (`trees.ts` trader tree). So release comes about 10 km out after `APPROACH` (range 10000), about 5 km out after `BACK_OFF` (range 5000), or 30 s later.
- **Oolite's timing:** stage 2 is answered only after the ship reaches the stage-1 holding point (12 port depths out and 12 off-axis, about 3 km by 3 km, `DockEntity.m:405-416`, `:328-346`).
- **Faithful equivalent:** port the clause literally. The difference in timing belongs to the stand-in, which is already E-265, and a WORLD-13 queue port restores it with no AI change.
  - Do **not** use `>= 5`. The oracle replay feeds the recorded stage-2 answer (`escort-dock.json`), so any other threshold diverges at tick 273.
  - The literal port releases the escorts **earlier and farther out** than Oolite. In both typical paths this is outside the BACK_OFF ring, which removes the diagnosed death mechanism.

### 3. Delayed events, group and owner in Wegolite [VERIFIED: read this session]
- **No timed message queue is needed.** `postAiEvent` (`src/sim/world/world.ts:1188`) queues the event. The priority module declares `drainAfterThink: true` (`src/sim/ai/priority/engine.ts:480`), so events the mother posts are drained right after her think in the same tick (`step.ts` think loop). That is the existing D-16/D-21 "fifo" residual against Oolite's nested delivery.
  - `AiEvent.n` carries the delay. `isWellFormedAiEvent` accepts a bounded `n` (`world.ts:1136-1150`).
  - `responses.replay.test.ts:162` already documents "`escortDock`'s delay travels in `n`".
  - Nothing is hashed, saved or sanitised for the queue: it is empty at the end of the step.
- **The event and handler already exist:**
  - `src/sim/ai/types.ts:110` has `"escortDock",`.
  - `handlers.ts` ESCORT set: `escortDock: "escort_escortDock",`.
  - `responses.ts:996-999` has `escortEscortDock(ctx)`, which calls `reconsiderNow(ctx);`.
  - `engine.ts:161-165` has `reconsiderNow`, which uses `0.1 + (10 - ship.accuracy) / 10`.
- **Group and owner:**
  - `addGroupMember(world, NO_ENTITY, id)` is the leave half, `setGroup:nil` (`group-members.ts:211-246`). It swap-removes the ship from the group order and sets `entity.ownerId = NO_ENTITY` only when the ship had a group record (`:225-228`).
  - Its header already names `dockEscorts` (`ShipEntity.m:12105-12135`) as a future caller that must go through it (`group-members.ts:38-41`).
  - Escorts are derived from `ownerId` (`escortsOf`, `src/sim/world/escort-order.ts:47-80`), so clearing the owner is how Wegolite says "the mother has no escorts". No mother-side write is needed.
  - `offerEscort` gives every escort the mother's `groupId` (`requests.ts:428-445`), so `escort.groupId === mother.groupId` is the merged model's form of `[escort group] == escortGroup`.
- **The release clause's count:** use `escortGroupShips(ctx, ctx.self).length > 1` (`helpers.ts:187-192`, `[id, ...ctx.view.escortsOf(id)]`), the same idiom as `inGroupOrEscorted` (`behaviours.ts:119`).

### 4. Recommended implementation
1. **`behaviours.ts:207-212`:**
   ```ts
   case "APPROACH_COORDINATES":
     if (escortGroupShips(ctx, self).length > 1 && instructions.dockingStage >= 2) {
       communicate(ctx, "oolite_dockEscorts", {}, 3);
       ctx.ctl.dockEscorts(self);
     }
   // falls through
   case "APPROACH": case "BACK_OFF":
   ```
   Also rewrite the docstring at `:163-168`.
2. **`control.ts`:** add `dockEscorts(id: EntityId): void`. **`control-impl.ts`:** implement it as `actor(id)` guard, then a world function such as `dockEscortsFor(world, motherId)`:
   ```
   const escorts = escortsOf(world, mother).map(e => e.id)   // copy first
   escorts.forEach((id, i) => {
     const e = world.store.get(id); if (!e) return
     if (e.groupId !== NO_ENTITY && e.groupId === motherShip.groupId) addGroupMember(world, NO_ENTITY, id)
     if (e.ownerId === mother) e.ownerId = NO_ENTITY
     postAiEvent(world, { to: id, name: "escortDock", n: Math.fround(i * 3 + 1.5) })
   })
   ```
   - Leave `steer.escortSlot` as it is; `offerEscort` overwrites it on any later join.
   - `setTargetStation:` has no counterpart: no JS reader, and the stub `tools/ai-harness/ai-host.ts:1450-1451` says the same.
3. **Fix every `ShipControl` literal:**
   - `tests/sim/world/control.test.ts:95` `CONTROL_MEMBERS`
   - `tests/sim/ai/priority/handlers.test.ts:504`
   - the timeline control at `tests/sim/ai/priority/replay.ts:2858`, which must write the mother's escorts `[]` and consume `recorded("dockEscorts")`
   - add `dockEscorts: ["escortDock"]` to `RECORDED_CALL_EVENTS` (`replay.ts:1634`)

### 5. What the port moves
- **Reachability** (`tests/oracles/ai/fixtures/manifest.json`):
  - `engineCalls.dockEscorts`: change `"status": "cut"` to `"port"` and drop `fidelity`, `owner` and `reason`; mirror another `port` engine call.
  - Add `dockEscorts: "ctx.ctl.dockEscorts("` to `ENGINE_CALL_PORTS` (`tests/guards/ai-reachability.test.ts:161`).
  - `events.escortDock`: change `"producer": "none"` to the `src/` file that holds `name: "escortDock"` (D-18 rule), and update its `note` and `owner`.
- **Replays:**
  - Remove `"dockEscorts"` from `UNCOMPARED_CALLS` (`replay.ts:1615`) and from `NOT_CONTROL_CALLS` (`behaviours.replay.test.ts:1157`).
  - Delete the `escort/escort-dock` exclusion (`escort.replay.test.ts:62-71`).
  - Replace the test "should still differ ... at the escorts only" (`:208-220`) with a whole-replay pass.
  - Expect two `kind: "fifo"` residuals for `escortDock` 1→2 and 1→3 at tick 273 in `tests/sim/ai/priority/residuals.ts`, because the oracle nests them at depth 1. Measure first; do not pre-pin.
- **Scenario:** `tests/sim/ai/scenarios/escort.scenario.test.ts:150-190` ("should dock itself after its mother has docked") asserts the cut's order (`left > motherLeft`). Rewrite it to pin:
  - the release when the mother first gets `APPROACH_COORDINATES`;
  - the escorts' `ownerId` and `groupId` set to `NO_ENTITY`;
  - the mother's distance at release greater than the BACK_OFF ring;
  - every escort docking with no `shipDestroyed`.
  Drop the "after the mother" order. Add a world-level unit test of `dockEscortsFor`: order, n values 1.5 and 4.5, `memberOrder` swap, owner-only escort, a dead escort skipped, a no-escort no-op.
- **Twin hashes** (`POPULATED_AI_HASH = "d12b7c97"`, `tick-parity.test.ts:763` and `traffic.spec.ts:474`): these move only if a mother with escorts gets `APPROACH_COORDINATES` before the pin tick. Run both; re-pin only on a measured cause.
- **Docs:**
  - FIDELITY E-265 (`FIDELITY.md:330`): remove "escort release on clearance (`dockEscorts`)" from the replaced list. Add (a) the timing divergence (released at the first stand-in stage-4 answer, not at the stage-1 holding point) and (b) the merged-group residual (Pitfall 3).
  - PROJECT.md row "NPC docking stand-in (Phase 23, D-01)" (`:402`): record the 2026-12-09 owner reversal.
  - Update the comments in `group-members.ts:38-41`, `replay.ts:1611`, `eval-replay.ts:226` and `behaviours.replay.test.ts:1154`.
  - E-343 is unchanged.
- **Acceptance and soak** (remote machine): `npm run test:acceptance`, which is required, and the collisions variant, which is recommended. Thresholds are frozen. Rerun the g0-s166 soak (`tests/measure/soak.measure.ts`) to confirm escort 124 survives and to count class-4 station-mouth deaths against the previous reading.

## Common Pitfalls
1. **Treating the delay as a delivery delay.** This would add a timed queue, a saved field and a snapshot v5 widening for nothing, and it would diverge from the oracle (both escorts wake at 2.875). Post at once with `n` = delay.
2. **Mutating while iterating.** `addGroupMember` swaps `memberOrder`, and `escortsOf` re-sorts on each read. Take the id list once before any write, as Oolite's `escortArray` copy does. Index `i` follows that copy.
3. **Merged-group residual (E-206/E-301).** When a mother's escort group is apart from its group (a police leader, `addedAsGroup`), Oolite's `setGroup:nil` removes the escort from the escort group only, and the mother's own group array still lists it. Wegolite's one `groupId` takes it out of both. Record this in E-265; it is not fixable without split groups.
4. **More ships on the corridor at once (E-343).** Escorts now dock alongside their mother instead of a minute after her. With no `id_lock`, congestion at stages 8 and 9 may raise the number of class-4 station-mouth deaths. The soak counts these, and the planner must report the number.
5. **An escort that is not escorting at release** (fighting, fleeing). It has no `escortDock` handler in its current set, so the event is a no-op. It loses its mother at once (`ownerId` cleared). This matches Oolite.
6. **Mother dead or retired.** There is no delayed message, so this cannot race. A retired mother's escorts are already handled by the existing leaderless path.
7. **Determinism.** There is no RNG draw: the `communicate` template is empty, and `reconsiderNow` depends on accuracy only. Event order is `escortsOf` order. The entity cap and snapshot are untouched: no new field, and `memberOrder` stays pristine-omit.

## Validation Architecture
| Behaviour | Test | Command |
|---|---|---|
| Release clause and oracle parity | `escort.replay.test.ts`, `behaviours.replay.test.ts` | `docker compose run --rm test npx vitest run tests/sim/ai/priority/escort.replay.test.ts tests/sim/ai/priority/behaviours.replay.test.ts` |
| `dockEscortsFor` world semantics | new unit test in `tests/sim/world/` (or `control.test.ts`) | targeted vitest |
| Manifest/producer/guards | `tests/guards/ai-reachability.test.ts`, `group-membership.test.ts` | targeted vitest |
| End-to-end escorted docking | `tests/sim/ai/scenarios/escort.scenario.test.ts` | targeted vitest |
| Twin hash | `tests/app/session/tick-parity.test.ts`, `tests/e2e/traffic.spec.ts` | test plus e2e on the remote machine |
| Full suite, acceptance, soak | remote machine | `docker compose run --rm test`, `npm run test:acceptance` (plus collisions), soak by hand |

Before running tests, load the `vitest` skill.

## Security Domain
Security enforcement is on. No input boundary is added. `dockEscorts` takes the actor id only, and the control's `actor(id)` guard refuses any id but the live actor. The events go through `postAiEvent`'s well-formedness check. ASVS V5 is met by the existing control guards; no other category applies.

## Assumptions Log
| # | Claim | Risk if wrong |
|---|---|---|
| A1 | The replay reports two "fifo" residuals for the nested `escortDock` events (by analogy with `offer-accepted`) | Low: measure, then pin |
| A2 | Typical release distance is 5-10 km, based on reading the stand-in and the trader tree, not on a run | Medium: the scenario assertion "outside the BACK_OFF ring" checks it |
| A3 | The twin hash pins are unaffected (no docking mother in the first ~8400 ticks) | Low: rerun |

## Open Questions
1. Should the release-timing divergence get its own FIDELITY row or a clause in E-265? I recommend a clause in E-265, because the cause is the stand-in.

## Sources
- `/home/opencode/git/oolite`:
  - `Resources/Scripts/oolite-priorityai.js` (:339-384, :459-465, :1828-1835, :2645-2668, :2953-3013, :3130-3140, :4925-4939, :6048-6084)
  - `src/Core/Entities/ShipEntity.m` (:5991-6047, :12104-12136, :12837-12842)
  - `src/Core/Entities/DockEntity.m` (:249-403, :405-503)
  - `Resources/AIs/oolite-escortAI.js`
- Wegolite files cited inline. Oracle fixture: `tests/oracles/ai/fixtures/escort/escort-dock.json`.
- No packages are installed and no external docs were needed.
