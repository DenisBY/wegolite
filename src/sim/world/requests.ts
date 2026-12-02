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

import { targetBody } from "../npc/target.js";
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
