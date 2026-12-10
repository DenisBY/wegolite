---
phase: 25-police-legal-status-bounty-and-rating
reviewed: 2026-12-09T22:43:01Z
depth: standard
files_reviewed: 102
files_reviewed_list:
  - index.html
  - src/app/game-session.ts
  - src/app/hud-model.ts
  - src/app/launch-guard.ts
  - src/app/probe.ts
  - src/app/session/context.ts
  - src/app/session/event-router.ts
  - src/app/session/flight-status-controller.ts
  - src/app/session/hyperspace-controller.ts
  - src/app/session/probe-publisher.ts
  - src/app/session/render-driver.ts
  - src/app/session/save-controller.ts
  - src/app/session/sim-driver.ts
  - src/app/session/start-session.ts
  - src/app/session/station-controller.ts
  - src/app/session/step-options.ts
  - src/app/session/traffic.ts
  - src/content/generated/comms.json
  - src/content/generated/manifest.json
  - src/content/schemas/comms.ts
  - src/main.ts
  - src/render/bodies/flashers.ts
  - src/render/bodies/npc-flashers.ts
  - src/render/hud/draw.ts
  - src/render/system-scene.ts
  - src/sim/ai/priority/behaviours-law.ts
  - src/sim/ai/priority/behaviours.ts
  - src/sim/ai/priority/conditions-combat.ts
  - src/sim/ai/priority/conditions-law.ts
  - src/sim/ai/priority/configurations-law.ts
  - src/sim/ai/priority/configurations-pirate.ts
  - src/sim/ai/priority/configurations.ts
  - src/sim/ai/priority/flags.ts
  - src/sim/ai/priority/handlers.ts
  - src/sim/ai/priority/helpers.ts
  - src/sim/ai/priority/odometer.ts
  - src/sim/ai/priority/responses.ts
  - src/sim/ai/priority/templates.ts
  - src/sim/ai/priority/trees.ts
  - src/sim/ai/priority/waypoints.ts
  - src/sim/combat/alert.ts
  - src/sim/combat/collide.ts
  - src/sim/combat/jettison.ts
  - src/sim/combat/kill-credit.ts
  - src/sim/combat/ledger.ts
  - src/sim/combat/state.ts
  - src/sim/combat/step.ts
  - src/sim/dock/computer.ts
  - src/sim/events.ts
  - src/sim/flight/step.ts
  - src/sim/law/bounty.ts
  - src/sim/law/contraband.ts
  - src/sim/law/dock-check.ts
  - src/sim/law/fine.ts
  - src/sim/law/legal-status.ts
  - src/sim/law/rating.ts
  - src/sim/npc/stats.ts
  - src/sim/rng.ts
  - src/sim/sim.ts
  - src/sim/world/contacts.ts
  - src/sim/world/control-impl.ts
  - src/sim/world/control.ts
  - src/sim/world/departure.ts
  - src/sim/world/entity.ts
  - src/sim/world/escort-order.ts
  - src/sim/world/group-members.ts
  - src/sim/world/ids.ts
  - src/sim/world/kill.ts
  - src/sim/world/limits.ts
  - src/sim/world/lost-target.ts
  - src/sim/world/offence.ts
  - src/sim/world/population/groups.ts
  - src/sim/world/population/kit.ts
  - src/sim/world/population/police.ts
  - src/sim/world/population/spawn.ts
  - src/sim/world/population/table.ts
  - src/sim/world/requests.ts
  - src/sim/world/sanitize.ts
  - src/sim/world/serialize.ts
  - src/sim/world/snapshot.ts
  - src/sim/world/station-launch.ts
  - src/sim/world/station-responder.ts
  - src/sim/world/step.ts
  - src/sim/world/threat.ts
  - src/sim/world/view-impl.ts
  - src/sim/world/view.ts
  - src/sim/world/world.ts
  - src/ui/docked.ts
  - src/ui/game-over.ts
  - src/ui/station-model.ts
  - tools/ai-harness/ai-host.ts
  - tools/ai-harness/ai-reach.test.ts
  - tools/ai-harness/ai-reach.ts
  - tools/ai-harness/ai-record.test.ts
  - tools/ai-harness/ai-record.ts
  - tools/ai-harness/load.ts
  - tools/oolite-ingest/convert/comms.test.ts
  - tools/oolite-ingest/convert/comms.ts
  - tools/oolite-ingest/convert/glb.test.ts
  - tools/oolite-ingest/convert/glb.ts
  - tools/oolite-reference/README.md
  - tools/oolite-reference/steps/law-probe.steps
findings:
  critical: 0
  warning: 0
  info: 3
  total: 3
  necessity: 0
status: issues_found
---

# Phase 25: Code Review Report

**Reviewed:** 2026-12-09T22:43:01Z
**Depth:** standard
**Files Reviewed:** 102
**Status:** issues_found

## Summary

This review covers the Phase 25 source diff `04b9df06..9020e0df` (the working tree equals `9020e0df`). The diff adds:

- the legal-status, bounty, rating, fine and contraband rules in `src/sim/law/`;
- the main-station responder and launch queue (`station-responder.ts`, `station-launch.ts`, the `departure.ts` additions);
- the offence broadcast and kill credit;
- the snapshot, sanitiser and hash support for `StationRecord`;
- the app-side fine, contraband and launch-question flows;
- the HUD, scanner and flasher changes;
- the comms and GLB ingest changes.

I compared each rule with the pinned Oolite source (7437f22):

- `PlayerEntity.m`: `markAsOffender`, `assistedPolice`, the docking fine, payback and the kill reward;
- `PlayerEntityControls.m`: the dock-computer fine roll;
- `ShipEntity.m`: `markAsOffender`, `broadcastOffence`, the police clean-up and the scanner colours;
- `StationEntity.m`: `launchPolice`, `launchDefenseShip`, `respondToAttackFrom`, `noteLostTarget` and the contraband penalty;
- `OOConstToString.m`: the legal-status words;
- `oolite-priorityai.js`, `oolite-stationAI.js` and `oolite-policeAI.js`.

The law arithmetic, the station's reaction order, the snapshot round trip and the contraband and launch-question flow all match Oolite or a recorded FIDELITY row. I found no blocker and no warning-level defect.

The three findings are rare-path divergences in the station launch queue. Each needs content without a ship for a role, or an unusual run of queued launches, before it shows. They are Info because none of them changes ordinary play.

I read the necessity rubric (`necessity-review.md`) and found no necessity issue. The bounds checks in `sanitize.ts`/`snapshot.ts` sit on a trust boundary (a loaded save), so they are not impossible-state guards. I ran no tests: this was a read-only review, and none of the findings needed a reproduction to confirm.

## Narrative Findings (AI reviewer)

## Info

### IN-01: The station launch queue can fill in play; the comment says only a crafted snapshot can fill it, and a launch past the cap is silently dropped

**File:** `src/sim/world/station-launch.ts:271-282` (with `src/sim/world/departure.ts:783-796`)
**Issue:** The `enqueue` comment claims "only a crafted snapshot gets there: the caps keep the counter, and so the queue, at 8 or below". That is not true. `countDockedShip` (`departure.ts:795`) lowers `world.station.launched` whenever a police ship or a `defense_ship` docks, and that includes population patrol police that the station never queued. So `launched` can drop below `pending.length`. Every hit on the station meanwhile calls `queuePolice`, which calls `abortAllDockings` and moves the launch block forward, so the queued entries can keep waiting.

At that point `queuePolice` still sees `launched < STATION_MAX_POLICE`, while the queue already holds `MAX_STATION_PENDING` (8) entries. `enqueue` then returns false, and the loop `break`s with no trace. Oolite's `addShipToLaunchQueue:withPriority:` has no cap: it queues the ship and counts it (`StationEntity.m:1355-1356`). The queue stays bounded, so this is not a robustness bug. The defects are the false invariant in the comment and an unrecorded divergence on a reachable path.

**Fix:** Change the comment to say the cap is reachable when docked patrol police lower `launched` (and not only from a crafted snapshot). Then either record the drop at the cap as a FIDELITY row (the launch is lost) or add a test that reaches it through `countDockedShip`, so the behaviour is pinned.

### IN-02: A queued launch dropped in `releasePending` still counts towards the police and defence caps

**File:** `src/sim/world/station-launch.ts:233-236, 241-246`
**Issue:** `enqueue` counts each entry in `world.station.launched` when it is queued. `releasePending` can then drop an entry without launching it: when `buildStationLaunchShip` gives `undefined`, or when `launchFromStation` refuses for any reason other than `storeFull` or `idExhausted` (`noBox`, `noSpeed`, `notPriority`, `malformed`, `outOfDomain`, `ai`). The counter is not lowered in either case, and only a docking lowers it again (`countDockedShip`).

Oolite counts only a ship that exists and passed `fitsInDock:` (`StationEntity.m:1344-1356`). A hull that does not fit, or a role that cannot build, is never counted there. In Wegolite each such drop removes one police or defence launch from the station for the rest of that world. The station's eight police can be lost entirely if the drop keeps happening. With stock content the police and interceptor hulls fit and build, so this only shows with mismatched content. That is why it is Info.

**Fix:** Lower the counter when an entry is dropped without a launch, in both drop paths:

```ts
function dropUnlaunched(world: World): void {
  dropFirst(world);
  if (world.station.launched > 0) world.station.launched -= 1;
}
```

Alternatively, check the hull fit (`shipBoxOfKind`) at enqueue time as Oolite does, so that an entry that cannot launch is never counted.

### IN-03: `queuePolice` repeats the same role draw after a missing role, so one missing role suppresses the whole call

**File:** `src/sim/world/station-launch.ts:118-129`
**Issue:** Each iteration takes its draw from `u32Draw(world, tick, POLICE_ROLE_SALT, pendingLength(world))`. When the drawn role has no record, the loop `continue`s without enqueueing, so `pendingLength(world)` does not change. Every later iteration in the same call therefore gets the same draw and the same missing role, and the call queues nothing. Oolite draws a fresh `Ranrot()` each iteration (`StationEntity.m:1338`), so a missing `interceptor` still lets later iterations pick `police`.

This only matters when the launch records lack one of the two roles, which stock content does not. It is a latent determinism-versus-fidelity trap for the content in later phases.

**Fix:** Mix the loop index into the draw so that each iteration is independent and still deterministic:

```ts
const draw = u32Draw(world, tick, POLICE_ROLE_SALT, pendingLength(world) * 4 + i);
```

Re-pin the affected goldens; the draw changes for every call.

## Points

**P1: Legal-status arithmetic. Sound.**

- `markOffender` ORs the offence bits and clamps to 65535 (`>>> 0` first), matching `PlayerEntity.m:6024-6040` and `ShipEntity.m:11827-11853`.
- Halving on arrival uses `Math.trunc`. `assistedPolice` uses `floor(x*4/5 + 0.5)`.
- The docking fine (500 or 1000 decicredits a point) and the payback that leaves at least one point follow `PlayerEntity.m:10450-10474`.
- The kill reward is 10 × bounty, or a tenth of that for cargo, buoys and rocks. The rating thresholds match.
- No path makes the status negative.
- No path applies an offence twice with a different result: the export and import penalties are ORs, so repeating one changes nothing.
- `legalStatusChanged` is announced only in flight and only when the word changes.

**P2: Snapshot, hash, sanitiser and determinism. No gaps found.**

- Every `StationRecord` field is serialised, parsed, sanitised and hashed (`;tgt`, `;dis`, `;wake`, `;pend`): `alert`, `launched`, `marks` (sorted, writer cap 24 and format cap 32), `target`, `distress`, `wakeAt`, `pending` (cap 8) and `launchBlockedUntil`.
- A pristine station leaves its fields out, so older saves widen cleanly.
- The `station` and `dockfine` streams are stateless: they are forked per tick or per docking and mixed with the tick, and are never stored (`rng.ts`, codes 13 and 14).
- `stationRandomFor` gives the same value in `stepWorld` and `resolveShots`.
- Group 3 (`STATION_GROUP_ID`) parses and round-trips.
- `markedForFines` is not saved. FIDELITY E-359 records that.

**P3: Station responder and launches. Faithful.**

- A hit on the main station marks the attacker (64, or 96 for the player at the threshold), then calls `launchPolice`, then broadcasts. That is Oolite's order (`StationEntity.m:1110-1155`, `respondToAttackFrom`).
- The friend test, the police launches against a live target below 8, `noteLostTarget` without an abort, and the defence-ship launches all follow Oolite. The defence ships come through the fight entry at red alert, and through distress with the cap of 3 and the shared counter.
- `abortAllDockings` runs after the police loop, including at the cap.
- The handlers match `oolite-priorityai.js:5819-6042` and `oolite-stationAI.js`.
- The only divergences found are the rare queue paths in IN-01 to IN-03.

**P4: Contraband and the launch question. The penalty can be neither avoided nor doubled.**

- The export check reads the full manifest on `launched`, before `loadHold`.
- The import check runs on `docked`, after `unloadHold` and before `payFine`.
- Both checks OR their bits, so repeating one adds nothing.
- The launch guard asks only on Home while docked and not during the pre-roll. Leaving Home, docking, launching or loading clears it, and `sameGoods` asks again after the cargo changes.
- Reloading the pre-launch anchor gives the same result.
- Jettisoning restricted goods before docking avoids the import penalty. Oolite behaves the same way, and import legality is 0 in the stock data anyway.

---

_Reviewed: 2026-12-09T22:43:01Z_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
