// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The group requests of Oolite's priority AI (Phase 23, plan 23-35): the help
 * call (`requestHelpFromGroup`), the distress call
 * (`broadcastDistressMessage`) and the escort offer (`offerToEscort`), as the
 * engine runs them for a JS AI (pin 7437f22).
 *
 * Each recipient gets its event through `postAiEvent` alone, in Oolite's
 * enumeration order (D-16): one event per enumeration position, so a ship two
 * enumerations reach gets one from each, and never one to a dead ship. The
 * inline rule of D-21 lives in `postAiEvent`: an event addressed to the ship
 * whose `drainAfterThink` module is running is delivered to it at the post,
 * each time the enumeration reaches it, and is never also queued; every other
 * event is queued for the next drain (plan 23-11).
 *
 * The functions read the world through the actor's own `WorldView` (the
 * control passes the view `invoke` built), so the target validity, the group
 * and escort lists, the unpowered scan, the role categories and the escort
 * capacity are the answers the actor's think sees.
 *
 * Total: a missing, dead or retired id, a ship without the state a request
 * needs, or any other malformed input posts nothing and changes nothing; no
 * function throws. A fan-out posts at most one event per group member plus one
 * per escort of a member, each a live ship, so it is bounded by twice
 * `MAX_ENTITIES` (the help call) or by the scan's 32 results (the distress
 * call); the per-tick budget and the inline depth of plan 23-11 bound the
 * delivery.
 */

import {
  foundTarget,
  messageExpiryTick,
  primaryAggressor,
  setFoundTarget,
} from "../ai/priority/state.js";
import { TICKS_PER_SECOND } from "../ai/time.js";
import { targetBody } from "../npc/target.js";
import { createRngState, rngNext } from "../rng.js";
import type { Entity } from "./entity.js";
import type { EntityId } from "./ids.js";
import { NO_ENTITY } from "./ids.js";
import type { WorldView } from "./view.js";
import { postAiEvent } from "./world.js";
import type { World } from "./world.js";

/**
 * Whether `ship`'s escort group is a group of its own, apart from its group
 * (`[ship escortGroup] != [ship group]` with more than one ship,
 * `ShipEntityAI.m:337`). Wegolite has no separate escort-group object: a
 * ship's escort group is the ship and the live ships it owns (`escortsOf`),
 * and every writer that gives a ship escorts makes it the founder of the
 * group they join (`setUpEscorts`, `src/sim/world/population/escorts.ts`, and
 * the escort offer's adoption, `offerEscort`), whose id is the ship's own. So
 * the escort group is the group exactly when the ship founded its group; a
 * ship with escorts in a group it did not found has a separate one.
 */
function hasSeparateEscortGroup(ship: Entity, view: WorldView): boolean {
  return ship.groupId !== ship.id && view.escortsOf(ship.id).length > 0;
}

/**
 * `groupAttackTarget` (`ShipEntityAI.m:315-348`), which the JS
 * `requestHelpFromGroup` runs: nothing without a valid primary target
 * (`primaryTarget`, `ShipEntity.m:8718-8735`; the rule of `targetBody`); a
 * requester without a group gets `helpRequestReceived(a = requester, b =
 * target)` itself (`:324-330`); a grouped one posts it to every live member of
 * its group in the group's order (ascending id, `groupMembers`), itself at its
 * own position, and after each member whose separate escort group holds more
 * than one ship, to that member's escorts, leader excluded, in escort order
 * (`:332-346`). The found target `:326`, `:333` and `:342` set is plan 23-11's
 * engine effect at the delivery of each event; the plist-only
 * `GROUP_ATTACK_TARGET` message has no consumer.
 *
 * The member list is read once, before the first post, as Oolite's
 * `mutationSafeEnumerator` copies the group; a ship that is dead by the time
 * its position comes gets nothing.
 */
export function postHelpRequest(
  world: World,
  view: WorldView,
  requester: EntityId,
): void {
  const self = world.store.get(requester);
  if (self === undefined) return;
  const target = targetBody(self, view);
  if (target === undefined) return;
  const post = (to: EntityId): void => {
    if (world.store.get(to) === undefined) return;
    postAiEvent(world, {
      to,
      name: "helpRequestReceived",
      a: requester,
      b: target.id,
    });
  };
  const members =
    self.groupId === NO_ENTITY ? [] : view.groupMembers(self.groupId);
  // `[self group] == nil`: the lone requester (`:324-330`). A ship whose group
  // record is gone is alone too.
  if (!members.includes(requester)) {
    post(requester);
    return;
  }
  for (const member of members) {
    post(member);
    const ship = world.store.get(member);
    if (ship === undefined || !hasSeparateEscortGroup(ship, view)) continue;
    for (const escort of view.escortsOf(member)) post(escort);
  }
}

/**
 * `broadcastDistressMessageWithDumping:NO`, the call the JS
 * `broadcastDistressMessage` makes (`OOJSShip.m:3657-3668`,
 * `ShipEntityAI.m:683-760`), for the live ship `sender` at `tick`:
 *
 * - the scan is the unpowered one (`checkScannerIgnoringUnpowered`, `:685`)
 *   and the found target is cleared (`DESTROY(_foundTarget)`, `:686`);
 * - without a primary aggressor (`:688-690`; a weak reference, so a gone one
 *   counts as none: the view's `isValid`) nothing more happens;
 * - `messageTime > 2.0 * randf()` returns (`:693`): `messageTime` is the
 *   sender's remaining message time in seconds, from its message expiry
 *   (plan 23-08's accessor; 0 once expired, as Oolite decays it to 0,
 *   `ShipEntity.m:2224-2227`), and the `randf()` is one draw of the sender's
 *   own combat stream, taken only after the aggressor check;
 * - each scanned ship in scan order: the player gets nothing from a JS AI
 *   (the `![self hasNewAI]` branch, `:715`, and the player has no crew for
 *   the other one), and a ship with crew gets `distressMessageReceived(a =
 *   aggressor, b = sender)` when the sender's bounty is 0 (`:728-730`). Crew
 *   is Oolite's piloted hull: every NPC ship has one, a pod is skipped by the
 *   unpowered scan, and a wreck, a missile and the statics have none.
 *
 * JS passes `NO`, so no cargo is ever dumped (`:703-707`), and the
 * plist-only `acceptDistressMessageFrom:` (`:737-744`) never runs.
 */
export function postDistress(
  world: World,
  view: WorldView,
  sender: EntityId,
  tick: number,
): void {
  const self = world.store.get(sender);
  if (self === undefined || self.ai === null) return;
  const scanned = view.scanner(sender, true);
  if (foundTarget(self.ai) !== NO_ENTITY) setFoundTarget(self.ai, NO_ENTITY);
  const aggressor = primaryAggressor(self.ai);
  if (aggressor === NO_ENTITY || !view.isValid(aggressor)) return;
  const stream = createRngState(self.rng.combat);
  // `randf()` at `:693`, the sender's own combat stream (never the "ai" one).
  const randf = rngNext(stream);
  self.rng.combat = stream.s;
  const expiry = messageExpiryTick(self.ai);
  const messageTime = expiry > tick ? (expiry - tick) / TICKS_PER_SECOND : 0;
  if (messageTime > 2 * randf) return;
  for (const id of scanned) {
    if (self.bounty !== 0) continue;
    if (world.store.get(id)?.kind !== "ship") continue;
    postAiEvent(world, {
      to: id,
      name: "distressMessageReceived",
      a: aggressor,
      b: sender,
    });
  }
}
