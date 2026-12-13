---
phase: 23-priority-ai-traders-and-pirates
reviewed: 2026-12-02T19:10:00Z
depth: standard
files_reviewed: 90
files_reviewed_list:
  - src/app/game-session.ts
  - src/app/hud-model.ts
  - src/app/session/context.ts
  - src/app/session/event-router.ts
  - src/app/session/hyperspace-controller.ts
  - src/app/session/sim-driver.ts
  - src/app/session/start-session.ts
  - src/app/session/step-options.ts
  - src/app/session/test-flags.ts
  - src/app/session/traffic.ts
  - src/content/auto-ai-map.ts
  - src/content/comms.ts
  - src/content/generated/comms.json
  - src/content/generated/manifest.json
  - src/content/generated/ships-npc.json
  - src/content/role-categories.ts
  - src/content/schemas/comms.ts
  - src/content/schemas/ship-npc.ts
  - src/content/stations.ts
  - src/content/types.ts
  - src/render/hud/draw.ts
  - src/render/hud/format.ts
  - src/render/hud/messages.ts
  - src/sim/ai/priority.ts
  - src/sim/ai/priority/behaviours.ts
  - src/sim/ai/priority/comms.ts
  - src/sim/ai/priority/conditions-combat.ts
  - src/sim/ai/priority/conditions-route.ts
  - src/sim/ai/priority/configurations.ts
  - src/sim/ai/priority/engine.ts
  - src/sim/ai/priority/flags.ts
  - src/sim/ai/priority/handlers.ts
  - src/sim/ai/priority/helpers.ts
  - src/sim/ai/priority/responses.ts
  - src/sim/ai/priority/state.ts
  - src/sim/ai/priority/templates.ts
  - src/sim/ai/priority/trees.ts
  - src/sim/ai/time.ts
  - src/sim/ai/types.ts
  - src/sim/combat/collide.ts
  - src/sim/combat/ledger.ts
  - src/sim/combat/step.ts
  - src/sim/dock/corridor.ts
  - src/sim/events.ts
  - src/sim/flight/step.ts
  - src/sim/npc/avoid.ts
  - src/sim/npc/behaviours/attack-close.ts
  - src/sim/npc/behaviours/attack-evade.ts
  - src/sim/npc/behaviours/attack.ts
  - src/sim/npc/behaviours/evasive.ts
  - src/sim/npc/behaviours/flee.ts
  - src/sim/npc/behaviours/fly-to-destination.ts
  - src/sim/npc/behaviours/land.ts
  - src/sim/npc/constants.ts
  - src/sim/npc/dispatch.ts
  - src/sim/npc/enter.ts
  - src/sim/npc/flight.ts
  - src/sim/npc/proximity.ts
  - src/sim/npc/stats.ts
  - src/sim/npc/target.ts
  - src/sim/npc/track.ts
  - src/sim/rng.ts
  - src/sim/sim.ts
  - src/sim/world/comms.ts
  - src/sim/world/control-impl.ts
  - src/sim/world/control.ts
  - src/sim/world/debris.ts
  - src/sim/world/departure.ts
  - src/sim/world/drift.ts
  - src/sim/world/ids.ts
  - src/sim/world/kill.ts
  - src/sim/world/limits.ts
  - src/sim/world/neighbourhood.ts
  - src/sim/world/population/escorts.ts
  - src/sim/world/population/groups.ts
  - src/sim/world/population/kit.ts
  - src/sim/world/population/spawn.ts
  - src/sim/world/requests.ts
  - src/sim/world/retire.ts
  - src/sim/world/sanitize.ts
  - src/sim/world/serialize.ts
  - src/sim/world/ship-field.ts
  - src/sim/world/snapshot.ts
  - src/sim/world/step.ts
  - src/sim/world/threat.ts
  - src/sim/world/view-impl.ts
  - src/sim/world/view.ts
  - src/sim/world/world.ts
  - src/ui/comms-text.ts
  - src/ui/station-model.ts
findings:
  critical: 0
  high: 0
  medium: 1
  low: 4
  warning: 1
  info: 4
  total: 5
  necessity: 0
status: issues_found
---

# Phase 23: Code Review Report

**Reviewed:** 2026-12-02T19:10:00Z
**Depth:** standard
**Files Reviewed:** 90 (`git diff 1c04fdc8 HEAD -- src`)
**Status:** issues_found

Severity words in this report map to the GSD tiers as: critical = Critical, high and medium = Warning (`WR-`), low = Info (`IN-`).

## Summary

No critical or high finding. One medium finding and four low findings. The medium finding is a fidelity gap in the NPC docking stand-in; the low ones are maintainability notes plus one latent hazard with no reproducing path today.

**What was read in depth** (every line, with Oolite cross-checks at pin 7437f22):

- `src/sim/world/step.ts`, `world.ts` (event posting, inline sink, budget), `control-impl.ts`, `requests.ts`, `comms.ts`, `kill.ts`, `retire.ts`, `departure.ts` (all 1609 lines), `view-impl.ts`, `threat.ts`, `neighbourhood.ts`, `ship-field.ts`, `snapshot.ts` and `serialize.ts` diffs, `sanitize.ts` station repair, `limits.ts`, `ids.ts`.
- `src/sim/ai/priority.ts`, `engine.ts`, `time.ts`, `handlers.ts` (engine effects), `comms.ts` (throttle, role setup), `behaviours.ts` (dock, enter witchspace), the draw sites of `configurations.ts` and `responses.ts`.
- `src/sim/combat/step.ts`, `ledger.ts`, `collide.ts` and `dock/corridor.ts` diffs.
- `src/sim/npc/flight.ts`, `track.ts`, `land.ts`, `fly-to-destination.ts`, `evasive.ts`, `flee.ts`, `enter.ts`, `target.ts`, `proximity.ts`, `avoid.ts`, `dispatch.ts`, `stats.ts` diffs, `population/spawn.ts` and `escorts.ts`, `sim.ts`.
- `src/app/session/*` diffs, `src/ui/comms-text.ts`, `src/render/hud/{messages,format,draw}.ts`, `src/content/comms.ts` and its schema.

**What was only sampled:** the oracle-replayed bodies of `helpers.ts`, `conditions-*.ts`, `templates.ts`, `flags.ts` and most of `responses.ts` and `state.ts`. For those I compared the entry points that the world seams depend on (`conditionInCombat`, `behaviourEnterWitchspace`, `communicate`, `setPriorities`, `_reconsiderList`, `_resetReconsideration`, the 15 `Math.random` sites that the trader and escort reach hits against the JS) and found them equal to the pinned source. No scenario was run in Docker; the findings below are by reading.

**Checked and found sound** (so the next reader need not redo it):

- Determinism: no `Math.random`, `Date` or unordered `Map`/`Set` iteration in the changed `src/sim` files. Engine draws (`exitSystemFor`, `postDistress`) take the ship's own `combat` stream and write it back before any other copy of it is live; the AI stream stays one-to-one with the JS draws. New hashed state (`station.launchBlockedUntil`, the packed params) is omitted when pristine and round-trips through snapshot, sanitiser and serialiser. `aiTickBudget`, `aiInline` and `playerComms` are transient and empty at tick boundaries.
- Events to dead ships: `store.get` returns undefined for a dead entity, so `deliverAiEvent`, `postHitReaction`, `postHelpRequest` and `broadcastComms` skip dead recipients. The inline sink is restored in `finally`, also when a handler throws.
- Units: `wakeTickAfter` is the strict float64 rule of `ShipEntity.m:2479-2482`; `communicate` windows, the 6 s `messageTime`, the 15 s witchspace entry, `LAUNCH_DELAY_TICKS` 720 and the retry 240 are in ticks consistently.
- `exitSystemFor` follows `performHyperSpaceExitReplace:toSystem:` (`ShipEntityAI.m:2392-2459`) in order, including the float fuel arithmetic; `shipThreatAssessment` equals `OOJSShip.m:3797-3916`; `realAlertCondition` equals `ShipEntity.m:12879-12932`; the injector ramp and burn equal `applyThrust:` and `increase_flight_speed:`.
- `src/app`: no `innerHTML`, `eval`, network or storage use is added. Comms text reaches the canvas through `fillText` only; params are validated in the sim (`commsParamsOf`, key and name patterns, length bounds) and are not re-expanded by `expandComms`.

## Warnings

### WR-01: Medium - an NPC in the docking lane is collider-exempt for every ship but pulled in only if it holds docking instructions

**File:** `src/sim/world/departure.ts:742-763` (capture), `src/sim/combat/collide.ts:740-775` (exemption), `src/sim/world/departure.ts:510-513` (instruction dropped)
**Issue:** In Oolite the pull-in belongs to the corridor function itself. `shipIsInDockingCorridor:` calls `pullInShipIfPermitted:` for any ship that is 90 % inside the lane or the 1.5x footprint (`DockEntity.m:711-713`, `:765-767`, `:776-783`), whether or not the ship ever asked for instructions. The port splits the two halves:

- `visitDockingCorridor` (`collide.ts`) exempts every NPC ship that has a compiled box and reports `kind !== "collider"` for the lane and the band, with no look at the AI.
- `captureDockingShips` (`departure.ts:754`) captures only a ship with `dockInstruction(ai) !== null`.

So a ship without instructions that is inside the lane is exempt from the station's octree test and is never docked. Two ways to get there:

1. A ship that follows its docking mother in formation (the escort release is a recorded cut, D-01). The mother is retired at 90 %; each escort, which holds no instruction, flies on inside the exempt lane. It is not pulled in and does not collide until it passes the tunnel end (`max.z < -depth`).
2. A ship whose instruction `dockingInstructionsFor` just cleared. `stationAnswer` returns null past the last stage (`:462-463`), and `:510-513` then calls `setDockInstruction(ai, null)`. The AI goes IDLE (`behaviourDockWithStation` perform IDLE plus `reconsiderNow`) and sits inside the lane. Oolite pulls it in on the next collision pass because the 90 % test runs on the ship's pose alone; here it never does, and `canAcceptEscort` and the proximity exemption now read it as a ship with no instruction too.

FIDELITY row E-222 (`FIDELITY.md:276`) says the pull-in is "of a ship holding docking instructions"; it does not say that a non-holder in the lane stays exempt and uncaptured, which is the part that differs from the C. A ship parked in the lane also counts as a body over 1000 kg in the launch cone of `dockingCorridorIsEmpty`, so it holds the next NPC launch (2 s retries) until it moves; no ordinary-play consumer launches before Phases 25 and 26.

**Fix:** Capture on the pose alone, as the C does, and keep the instruction only as steering state:

```ts
// departure.ts captureDockingShips: drop the instruction gate
const ai = entity.ai;
if (ai === null || !isPriorityBuilt(ai)) continue; // or any ship with a box
if (!isCaptured(port, entity)) continue;
retireShip(world, entity.id, "docked");
blockLaunches(world, hooks.tick, LAUNCH_DELAY_TICKS);
```

If capturing every ship is judged too broad for this phase (a Phase 14/17 pilot with a box could be removed), restrict it to priority-built ships and add the divergence to the FIDELITY row, with a test where an escort without instructions flies into the slot behind its mother.

## Info

### IN-01: Low - the same escort and group ordering rule is written four times

**File:** `src/sim/world/view-impl.ts:660-690` (`groupMemberIds`, `escortIds`), `src/sim/world/departure.ts:1424-1449` (`escortIdsOf`, `groupIdsOf`), `src/sim/world/control-impl.ts:200-215` (`escortGroupShips`), `src/sim/world/requests.ts` (reads `view.escortsOf`)
**Issue:** Oolite's group and escort enumeration order (live ships whose `ownerId` is the mother, sorted by `steer.escortSlot` then id; group members by ascending id) is re-implemented in three modules, each filtering `world.store.live` with its own predicate (`escortGroupShips` additionally requires the same `aiKey`, the other two do not). The fan-out order is observable (`requestHelpFromGroup`, `wormholeEscorts`, `standDownEscorts`) and is part of the D-16 ordering contract. A later change to one copy (a new tie-break, a second escort field, the 16-slot rule) will silently reorder events in one of the paths and not the others, and only the oracle fixtures that reach that path would show it.
**Fix:** Put `escortsOf(world, mother)` and `groupMembersOf(world, groupId)` in one world-side module (for example `src/sim/world/groups.ts`) and have `view-impl.ts`, `departure.ts` and `control-impl.ts` call them. Keep the `aiKey` filter as an argument of the control's use.

### IN-02: Low - `comms.json` is fetched and validated in every session, although only an AI-on session can show a comms message

**File:** `src/app/session/start-session.ts:307` (the `loadComms()` call), `src/app/session/start-session.ts:356`
**Issue:** D-19 gates the two AI tables (`loadAutoAiMap`, `loadRoleCategories`) on `traffic && ai` so that "an ordinary session fetches neither chunk". `loadComms()` sits in the same `Promise.all` but is not gated. The only producer of the `commsMessage` event is the priority AI, which is off in ordinary play until Phase 23.1 (`AI_DEFAULT = false`). A rejected or malformed `comms.json` chunk therefore fails the boot (`onBootFailure`) in the default build for content that cannot yet be used. It is a robustness cost with no player benefit until 23.1.
**Fix:** Load it with the AI tables:

```ts
ctx.runtime.testFlags.traffic && ctx.runtime.testFlags.ai
  ? loaders.loadComms()
  : Promise.resolve(undefined),
```

`ctx.core.comms` is already typed `CommsStrings | undefined` and `commsMessage` already breaks out when it is undefined, so nothing else changes.

### IN-03: Low - `postAiEvent` delivers inline to an actor that may have left the world during the same call

**File:** `src/sim/world/world.ts:1046-1072`, `src/sim/world/step.ts:535-543`
**Issue:** The inline sink is keyed by the actor's id and stays installed for the whole `think` or `onEvent` call. `exitSystemFor` retires the actor (`retireShip(..., "jumped")`) in the middle of that call and the AI keeps running (`behaviourEnterWitchspace` goes on to `notifyGroupOfWormhole` and `forgetWitchspaceEntry`). Any event posted to the actor's own id after that point would run `onEvent` on a dead ship, with `ctx.random` advancing its AI stream. I traced every post that can follow an exit today (`suggestWormhole` skips dead ids, `postHelpRequest`, `postDistress` and `broadcastComms` return on a missing sender, `clearTarget` goes through `actor(id)`), and none reaches it, so this is a latent hazard and not a defect.
**Fix:** One line in `postAiEvent`'s inline branch makes the rule structural instead of path-dependent: require `world.store.get(copy.to) !== undefined` before delivering inline, and fall through to the queue (where `deliverAiEvent` already drops it) otherwise.

### IN-04: Low - `ShipControl.notifyGroupOfWormhole` is an empty body that ignores its argument

**File:** `src/sim/world/control-impl.ts:523-527`
**Issue:** The member does `void id;` and nothing else; the group and escort wormholes are made inside `exitSystemFor`. It is kept so the ported `behaviourEnterWitchspace` can call it at the same program point as the JS (`:3085-3091`), which is a reasonable seam, but the comment is the only thing telling a reader that the call does nothing. If a later plan moves the group notification out of `exitSystemFor` (as Oolite has it), this member is the place, and an empty implementation that type-checks is easy to leave in by mistake.
**Fix:** Leave the seam and add a guard test that fails when `exitSystemFor` stops giving the group its wormhole while this member is still empty, or move the group step into this member now (the escorts-first order of `:2456-2458` is already written in `exitSystemFor` and can be lifted unchanged).

---

_Reviewed: 2026-12-02T19:10:00Z_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
