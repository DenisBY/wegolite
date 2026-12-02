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
 * - group members: the live entities whose `groupId` is the group's,
 *   ascending by id: the order they were spawned in, which is the insertion
 *   order of Oolite's `OOShipGroup` (the founding leader first); none without
 *   a group record.
 *
 * Pure: reads the store and the group records, writes nothing.
 */

import type { Entity } from "./entity.js";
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

/** The ids of the live members of the group `groupId` in the order they joined; none without a group record. */
export function groupMemberIdsOf(world: World, groupId: EntityId): EntityId[] {
  if (groupId === NO_ENTITY) return [];
  if (!world.groups.some((group) => group.id === groupId)) return [];
  const members: EntityId[] = [];
  for (const entity of world.store.live) {
    if (!entity.dead && entity.groupId === groupId) members.push(entity.id);
  }
  return members;
}
