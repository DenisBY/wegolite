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
 *   missile or a wreck leads no escort), in Oolite's escort group order (plan
 *   23.1-23, review R13-M1): Oolite's escort group is an `OOShipGroup` whose
 *   array `escortEnumerator` walks (`ShipEntity.m:6035-6047`), the same array
 *   as the mother's group when the mother has no other group
 *   (`:11960-11961`), and Wegolite merges the two (FIDELITY E-206). So the
 *   escorts the mother's group lists come first, by their index there; every
 *   other escort (a mother or escort with no group, an escort outside the
 *   mother's group) follows by escort slot, ties by ascending id. Formation
 *   slots themselves are not changed (plan 14-19's fixed slots);
 * - group members: the live entities whose `groupId` is the group's, in
 *   Oolite's `OOShipGroup` member order (owner decision of 2026-12-05, plan
 *   23.1-23): a join appends, a member that leaves is replaced by the group's
 *   last member (`OOShipGroup.m:268-296`); the order is kept by
 *   `./group-members.ts`. A member dead but not yet committed is skipped in
 *   place. None without a group record, except the main station's group
 *   (plan 25-12): the station, its leader, stands first, also while the
 *   record is pruned, though it is never stored in a member order.
 *
 * Pure: reads the store and the group records, writes nothing.
 */

import { isEscapeCapsule } from "./capsule.js";
import type { Entity } from "./entity.js";
import { groupOrderOf } from "./group-members.js";
import { MAIN_STATION_ID, NO_ENTITY, STATION_GROUP_ID } from "./ids.js";
import type { EntityId } from "./ids.js";
import type { World } from "./world.js";

/**
 * The live escorts of `mother`: those whose id `groupMemberIdsOf(world,
 * mother.groupId)` lists, in that group order, then the rest by escort slot,
 * ties by ascending id; none for no mother. A mother dead but not yet
 * committed is still read for its group. A mother whose escort group is
 * apart from its group (it did not found its group, or founded a group added
 * as one, plan 25-12) has its escorts in an array of their own in Oolite,
 * appended as they joined (`ShipEntity.m:11959`): they are read by escort
 * slot, the lowest free one at each join, ties by ascending id.
 *
 * An escape capsule is never an escort (Phase 32, AI-17): its owner is the
 * ship that launched or towed it (`launchPodWithCrew:`, `ShipEntity.m:2061`),
 * and Oolite's escort group never holds a pod.
 */
export function escortsOf(world: World, mother: EntityId): Entity[] {
  if (mother === NO_ENTITY) return [];
  const escorts: Entity[] = [];
  let motherGroup: EntityId = NO_ENTITY;
  for (const entity of world.store.live) {
    if (entity.id === mother) motherGroup = entity.groupId;
    else if (
      !entity.dead &&
      entity.kind === "ship" &&
      entity.ownerId === mother &&
      !isEscapeCapsule(entity)
    ) {
      escorts.push(entity);
    }
  }
  const index = new Map<EntityId, number>();
  const apart =
    motherGroup !== mother ||
    world.groups.some(
      (group) => group.id === motherGroup && group.addedAsGroup === true,
    );
  if (!apart) {
    groupMemberIdsOf(world, motherGroup).forEach((id, i) => index.set(id, i));
  }
  escorts.sort((a, b) => {
    const ia = index.get(a.id);
    const ib = index.get(b.id);
    if (ia !== undefined && ib !== undefined) return ia - ib;
    if (ia !== undefined) return -1;
    if (ib !== undefined) return 1;
    return a.steer.escortSlot - b.steer.escortSlot || a.id - b.id;
  });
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
 *
 * The main station's group (`STATION_GROUP_ID`, plan 25-12) lists the station
 * first: Oolite's `system.mainStation.group` holds the station as its leader
 * and first member (`setLeader:` adds it, `OOShipGroup.m:159-167`) for the
 * station's whole life, so it stands there with or without the record, which
 * Wegolite prunes with the group's last ship. The station is never stored:
 * it is in no member order and not in the store, so this is the one place
 * that adds it.
 */
export function groupMemberIdsOf(world: World, groupId: EntityId): EntityId[] {
  if (groupId === NO_ENTITY) return [];
  const station = groupId === STATION_GROUP_ID ? [MAIN_STATION_ID] : [];
  const record = world.groups.find((group) => group.id === groupId);
  if (record === undefined) return station;
  return [
    ...station,
    ...groupOrderOf(world, record).filter(
      (id) => world.store.get(id) !== undefined,
    ),
  ];
}
