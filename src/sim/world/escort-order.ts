// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The one enumeration order of a mother's escorts and of a group's members
 * (Phase 23 D-16; review finding F9, IN-01). The fan-outs that walk them
 * (`requestHelpFromGroup`, the escort and group wormholes, `standDownEscorts`)
 * are observable, so the view, the control and the departures read the same
 * order from here:
 *
 * - escorts: the live ships the mother owns (`ownerId`; the owner of a pod, a
 *   missile or a wreck leads no escort), by escort slot, ties by ascending id;
 * - group members: the live entities whose `groupId` is the group's, in
 *   Oolite's `OOShipGroup` member order (owner decision of 2026-12-05, plan
 *   23.1-23): a join appends, a member that leaves is replaced by the group's
 *   last member (`OOShipGroup.m:268-296`); the order is kept by
 *   `./group-members.ts`. A member dead but not yet committed is skipped in
 *   place. None without a group record.
 *
 * Pure: reads the store and the group records, writes nothing.
 */

import type { Entity } from "./entity.js";
import { groupOrderOf } from "./group-members.js";
import { NO_ENTITY } from "./ids.js";
import type { EntityId } from "./ids.js";
import type { World } from "./world.js";

/** The live escorts of `mother`, by escort slot, ties by ascending id; none for no mother. */
export function escortsOf(world: World, mother: EntityId): Entity[] {
  if (mother === NO_ENTITY) return [];
  const escorts: Entity[] = [];
  for (const entity of world.store.live) {
    if (
      !entity.dead &&
      entity.kind === "ship" &&
      entity.id !== mother &&
      entity.ownerId === mother
    ) {
      escorts.push(entity);
    }
  }
  escorts.sort(
    (a, b) => a.steer.escortSlot - b.steer.escortSlot || a.id - b.id,
  );
  return escorts;
}

/** The ids of `escortsOf(world, mother)`, in that order. */
export function escortIdsOf(world: World, mother: EntityId): EntityId[] {
  return escortsOf(world, mother).map((entity) => entity.id);
}

/**
 * The ids of the live members of the group `groupId` in Oolite's member order
 * (`groupOrderOf`), a member dead but not yet committed skipped with the rest
 * kept in place (Oolite lists a removed ship until its release, so a same-tick
 * walk sees the others where they stood); none without a group record.
 */
export function groupMemberIdsOf(world: World, groupId: EntityId): EntityId[] {
  if (groupId === NO_ENTITY) return [];
  const record = world.groups.find((group) => group.id === groupId);
  if (record === undefined) return [];
  return groupOrderOf(world, record).filter(
    (id) => world.store.get(id) !== undefined,
  );
}
