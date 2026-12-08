---
phase: 24-loot-scooping-and-jettison
reviewed: 2026-12-08T06:12:18Z
depth: standard
files_reviewed: 94
files_reviewed_list:
  - index.html
  - src/app/game-session.ts
  - src/app/hud-model.ts
  - src/app/jettison-guard.ts
  - src/app/probe.ts
  - src/app/session/context.ts
  - src/app/session/event-router.ts
  - src/app/session/flight-status-controller.ts
  - src/app/session/frame-loop.ts
  - src/app/session/hyperspace-controller.ts
  - src/app/session/probe-publisher.ts
  - src/app/session/render-driver.ts
  - src/app/session/save-controller.ts
  - src/app/session/sim-driver.ts
  - src/app/session/start-session.ts
  - src/app/session/station-controller.ts
  - src/app/session/step-options.ts
  - src/content/generated/manifest.json
  - src/content/generated/ships-npc.json
  - src/content/generated/ships-static-hulls.json
  - src/content/schemas/ship-npc.ts
  - src/input/actions.ts
  - src/input/bindings.ts
  - src/input/keyboard.ts
  - src/main.ts
  - src/persistence/autosave.ts
  - src/persistence/save.ts
  - src/render/hud/draw.ts
  - src/sim/ai/priority/behaviours-pirate.ts
  - src/sim/ai/priority/behaviours.ts
  - src/sim/ai/priority/conditions-pirate.ts
  - src/sim/ai/priority/conditions-route.ts
  - src/sim/ai/priority/handlers.ts
  - src/sim/ai/priority/responses.ts
  - src/sim/ai/priority/trees.ts
  - src/sim/ai/test-spawn.ts
  - src/sim/ai/types.ts
  - src/sim/combat/collide.ts
  - src/sim/combat/fleeing.ts
  - src/sim/combat/ident.ts
  - src/sim/combat/internal-damage.ts
  - src/sim/combat/jettison.ts
  - src/sim/combat/ledger.ts
  - src/sim/combat/response.ts
  - src/sim/combat/scoop.ts
  - src/sim/combat/state.ts
  - src/sim/combat/step.ts
  - src/sim/combat/weapons.ts
  - src/sim/commands.ts
  - src/sim/economy/cargo.ts
  - src/sim/events.ts
  - src/sim/flight/controller.ts
  - src/sim/npc/behaviours/collect.ts
  - src/sim/npc/behaviours/intercept.ts
  - src/sim/npc/constants.ts
  - src/sim/npc/dispatch.ts
  - src/sim/npc/enter.ts
  - src/sim/npc/stats.ts
  - src/sim/player/outfitting.ts
  - src/sim/rng.ts
  - src/sim/sim.ts
  - src/sim/state.ts
  - src/sim/world/contacts.ts
  - src/sim/world/control-impl.ts
  - src/sim/world/control.ts
  - src/sim/world/debris.ts
  - src/sim/world/departure.ts
  - src/sim/world/eject.ts
  - src/sim/world/entity.ts
  - src/sim/world/kill.ts
  - src/sim/world/limits.ts
  - src/sim/world/lost-target.ts
  - src/sim/world/npc-dump.ts
  - src/sim/world/npc-hold.ts
  - src/sim/world/sanitize.ts
  - src/sim/world/serialize.ts
  - src/sim/world/ship-field.ts
  - src/sim/world/snapshot.ts
  - src/sim/world/step.ts
  - src/sim/world/view-impl.ts
  - src/sim/world/view.ts
  - src/sim/world/world.ts
  - src/ui/flight-status.ts
  - src/ui/station-model.ts
  - src/ui/station-nav.ts
  - src/ui/station.ts
  - src/ui/status-panel.ts
  - tools/ai-harness/ai-host.ts
  - tools/ai-harness/ai-reach.ts
  - tools/ai-harness/ai-record.ts
  - tools/oolite-ingest/convert/npc-ships.test.ts
  - tools/oolite-ingest/convert/npc-ships.ts
  - tools/oolite-ingest/convert/static-hulls.test.ts
  - tools/oolite-ingest/convert/static-hulls.ts
findings:
  critical: 1
  warning: 0
  info: 1
  total: 2
  necessity: 0
status: issues_found
---

# Phase 24: Code Review Report

**Reviewed:** 2026-12-08T06:12:18Z
**Depth:** standard
**Files Reviewed:** 94
**Status:** issues_found

## Summary

Reviewed: the source changes from `a7808c15` to `f0cfb197`, the simulation and the saves first. The three generated JSON files were read as diffs only. Fidelity was checked against the Oolite checkout at 7437f22.

There is one blocker. A pod can hold Alien Items, the player can scoop it, and from then on every save is refused. It sits between three modules that are each consistent on their own: the pod draw uses all 17 goods, while the save and the market accept 16.

Checked against Oolite, with no unrecorded divergence found: the tractor, the scoop tests and capture order, the "dibs" rules, the jettison and rotation, the launch and dock conversion of the hold, the NPC dump queue and the pirates' salvage collection. Cargo is conserved across launch, jettison, scoop, dock, jump, Load and cargo damage on the paths I read. No save path runs in the `launching` mode.

Two container checks ran from a scratch directory, since deleted. Their results are quoted in CR-01 and IN-01. I did not run the full test suite, a browser test or the acceptance run.

## Narrative Findings (AI reviewer)

## Critical Issues

### CR-01: Scooping a pod of Alien Items blocks every save, and the good cannot be sold or seen

**Classification:** BLOCKER

**File:** `src/persistence/save.ts:743` (held pods) and `src/persistence/save.ts:718` (docked cargo), with `src/main.ts:212`, `src/sim/combat/scoop.ts:139`, `src/sim/world/debris.ts:794`, `src/sim/economy/trade.ts:239`, `src/ui/station-model.ts:745`

**Issue:** `drawPodContents` picks from the whole commodity catalogue, Alien Items included. For a `scarce`, `contraband` or `pirate` hold the weight of a good is `64 - stock`. Alien Items always has stock 0, so it has the highest weight possible. This is Oolite's rule (`Universe.m:3880-3940`) and is correct.

The player's side was built when cargo could only be bought:

- `main.ts` leaves `alien_items` out of the save's commodity allow-list ("visible but never held").
- `validateSaveSemantics` refuses a save with such a pod or cargo entry.
- `planSell` refuses the good as `notTradeable`.
- F5 filters it out of the manifest.

`canScoop` and `stowCaptures` have no such limit, so since this phase the good can be held.

Measured in the container with the production draw and market, over all systems of galaxy 0 (204,800 pods per kind):

| Cargo kind | Pods with Alien Items |
| --- | --- |
| plentiful | 0 % |
| scarce | 11.35 % |
| contraband | 8.87 % |
| pirate | 8.87 % |

A second check put one captured pod through `stowCaptures`, `unloadCargoPods`, `encodeSave`, `isEncodedSaveValid` and `planSell`. With Food both the in-flight and the docked save are valid and the sale succeeds. With Alien Items both saves are invalid and the sale is refused with `notTradeable`.

**Failure scenario:**

1. The player destroys a pirate and scoops its pods. About one pod in eleven is Alien Items.
2. The player jumps. The arrival autosave is refused as `invalid-save`, and nothing on the flight screen says so.
3. The player docks. The pod merges into the manifest and the docking autosave is refused. Every later trade, refit, refuel, pre-launch and manual F2 save is refused too. The station shows "Save failed — progress not saved" without a reason.
4. F8 shows the good as held, but its row cannot be selected, so it cannot be sold. F5 does not list it, although its tonne counts in the cargo total.
5. A death or a closed tab loses all progress since the last save before the scoop.

The only way out is to launch, rotate to the pod and jettison it, and nothing tells the player to do that.

In Oolite the good is ordinary cargo: `trySellingCommodity:all:` (`PlayerEntity.m:10074-10114`) has no such refusal, and the manifest lists every good held (`PlayerEntity.m:7390-7425`). No FIDELITY row records the difference for a scooped pod.

The tests pin the conflict instead of finding it. `tests/persistence/save-v6.test.ts:382` expects "Alien Items, which cargo never holds" to be corrupt, and no test takes the goods the draw can produce through a save.

**Fix:** Make Alien Items an ordinary good, as in Oolite. Its stock of 0 already prevents buying it.

```ts
// tools/oolite-ingest/convert/commodities.ts:263, then regenerate the content
tradeable: true,

// src/main.ts:210-214
commodities: new Map(commodities.map((item) => [item.key, item.unit])),
```

`MAX_SAVE_CARGO_ENTRIES` is already 17, so the schema needs no change. The fix also has to cover:

- the comments that say cargo has 16 goods, and the tests that pin `tradeable: false` and the refusal (content golden, trade, market, F5, save);
- the PROJECT.md decision that made the good untradeable, which this revises;
- a regression test that takes every good of the catalogue through scoop, in-flight save, dock, docked save and sale. It should build its allow-list with the same function the boot uses, so the two lists cannot drift apart again.

Removing Alien Items from the pod draw would also unblock the saves. It would change the weights of every other good and be a new divergence from Oolite, so I do not recommend it.

## Info

### IN-01: The jettison confirmation can throw out a different commodity than the prompt named

**File:** `src/app/jettison-guard.ts:106-112`

**Issue:** The guard stores only the tick of the first press (`armedAt`), not the commodity the prompt named. A scooped pod goes to index 0, the eject position (`src/sim/combat/scoop.ts:374`). So the player can press Shift+D and read "Press Shift+D again to jettison Food.", capture a pod of Gold in tow, and press again within 3 s. The Gold is thrown out. The container check confirmed that the second press is forwarded after the next commodity changed from Food to Gold.

It needs a capture inside the 3 s window, and the lost pod can be scooped again, so the cost is small. It does weaken the guard in the case it exists for. A Shift+R between the two presses has the same effect, but there the player chose the new commodity and was told its name.

**Fix:** Store the commodity with the arming press and confirm only when it is unchanged; otherwise ask again with the new name.

```ts
if (
  within(state.armedAt, tick, CONFIRM_TICKS) &&
  state.armedFor === commodity
) {
  // confirm as today, and clear armedFor
}
// otherwise arm: { ...next, armedAt: tick, armedFor: commodity }
```

## Points

### P1: E-356, the later pods of an NPC dump follow the game clock

**Verdict: the record is accurate, and the divergence is clearly better.**

`ShipDumpCargo` queues the later calls with `performSelector:withObject:afterDelay:0.75 * i` (`OOJSShip.m:2186-2188`), which is a real-time run-loop timer. Wegolite stores one due tick per call, 90 ticks apart (`src/sim/world/npc-dump.ts`). At normal speed the result is the same. While the game clock stops, Oolite's timers keep running and Wegolite's schedule waits. A real-time timer would break determinism and could not be put in a snapshot.

The record's claim about the 256-call bound also holds: one request is at most 64 calls, and a pirate demand is at most 25 pods.

### P2: E-136, a full NPC hold and the cap of 200 pods

**Verdict: the record matches the code and Oolite.**

- A touched pod is refused by `canScoop` when the hold is full and is then rammed, as in Oolite (`ShipEntity.m:11035-11042, 11183-11209`).
- A pod already in tow that reaches a full hold is let go. Oolite keeps it following. The row records this.
- The cap is `min(maxCargo, 200)`. Only `anaconda` and `anaconda-pirate` (250) are above it, as the row says. Oolite also limits a spawned hold to 200 (`ShipEntity.m:7336-7342`) but has no such limit on scooping.

One detail is not in the row. `WorldView.cargoSpace` (`src/sim/world/view-impl.ts:1015-1021`) still reports a capacity of 250, so a pirate Anaconda with 200 pods would pass `conditionCanScoopCargo` and then ram the pods it goes for. This is practically unreachable: `likely_cargo` is 125, so a pirate Anaconda spawns with at most 93 pods and would have to scoop more than 100. I do not count it as a finding. Using the same `min` in `cargoSpace` would remove it.

### P3: `MAX_SAVE_CHARS` = 73,728

**Verdict: no legal state can produce a longer save.**

The documented worst case, every field at its schema maximum with worst-case escaping, is 50,274 characters, and `tests/persistence/save-v6.test.ts` measures it. The semantic rules and allow-lists keep a real save far below that.

If a longer save were ever produced, the writer gate (`src/persistence/save.ts:837`) would refuse it as `invalid-save`. The previous save would stay untouched and the game would go on. The station screen would show "Save failed — progress not saved"; in flight the player would see nothing. CR-01 reaches that same outcome today, through the commodity check and not the length.

### P4: a pod jettisoned just outside the port vanished from the scanner

**Verdict: this is Oolite's behaviour, apart from the recorded cube box (E-221). I read the code and did not replay the reported case.**

The pod leaves backwards, towards the port when the player is flying out. Two things can then happen:

- **In the docking lane:** the corridor exempts it from the hull test. Once it is 90 % inside, `dockDebrisPiece` (`src/sim/world/debris.ts:955`) removes it with no explosion and no credit, and the station holds its launches for 6 s. This is the likely cause of the report.
- **Beside the lane:** it hits the station's hull and can be destroyed (E-218).

Oolite does the same. `shipIsInDockingCorridor:` applies to any ship entity, pods included, and `pullInShipIfPermitted:` calls `enterDock:`, which removes it from the universe (`DockEntity.m:626-629, 776-783`, `ShipEntity.m:11706-11718`). The cube box only makes a pod on the axis dock slightly earlier, and a pod near the edge leave the lane slightly sooner.

The cargo is lost to the player in both games. It is not duplicated and leaves no dangling id.

---

_Reviewed: 2026-12-08T06:12:18Z_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
