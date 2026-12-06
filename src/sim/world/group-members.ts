// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Oolite's group member order (owner decision of 2026-12-05, "as in Oolite";
 * plan 23.1-23; pin 7437f22).
 *
 * Oolite keeps a group's members in `OOShipGroup`'s `_members` array:
 *
 * - A join (a spawn, `addShip:`, `setGroup:`, `acceptAsEscort:`,
 *   `behaviourJoinTargetGroup`) stores the ship at `_count`, so it comes last
 *   (`OOShipGroup.m:247-266`); a member that joins again changes nothing.
 * - A removal moves the last member into the gap,
 *   `_members[index] = _members[--_count]` (`OOShipGroup.m:268-296`, the move
 *   at :285), then leaves the ship with no group and no owner
 *   (`[ship setGroup:nil]`, `[ship setOwner:ship]`, :289-290). The leader's
 *   removal first clears the leader (:277-278), whose nil entry takes the gap
 *   and is compacted by the same move (:381-391, :411-420), which equals one
 *   swap: [1, 2, 3] minus 1 reads [3, 2].
 * - A death (`getDestroyedBy`, `becomeExplosion`), a dock (`enterDock`) and a
 *   landing (`landOnPlanet`) go through `removeEntity:`, which keeps the ship
 *   in `entitiesDeadThisUpdate` (`Universe.m:5128-5135`); that set is
 *   autoreleased after the update (:6668) and released when the pool drains,
 *   and the ship's `dealloc` calls `removeShip:` on its group and escort group
 *   (`ShipEntity.m:1044-1047`). Wegolite applies those removals at the commit
 *   (`leaveGroupsAtCommit`, called by `commitWorld`).
 *
 * Wegolite stores the array as `GroupRecord.memberOrder` only while it is not
 * ascending id order (pristine-omit): every spawn and every join of a higher
 * id appends in ascending order, so an absent list means ascending id.
 * Membership itself stays derived from `Entity.groupId`.
 *
 * Residuals (the Key Decisions row "Oolite group member order"):
 *
 * - One commit's removals are applied in ascending id; Oolite releases them in
 *   the autorelease pool's order, which is not reproducible.
 * - A jumped ship leaves at its commit (Phase 23 D-02 retires it at once);
 *   Oolite's wormhole retains it (`WormholeEntity.m:281`), so its group keeps
 *   it until the wormhole releases it.
 *
 * Every function is total and never throws.
 */

import { NO_ENTITY } from "./ids.js";
import type { EntityId } from "./ids.js";
import type { GroupRecord, World } from "./world.js";

/** The record of `groupId`, or undefined for `NO_ENTITY` or an id no record has. */
function recordOf(world: World, groupId: EntityId): GroupRecord | undefined {
  if (groupId === NO_ENTITY) return undefined;
  return world.groups.find((record) => record.id === groupId);
}

/**
 * The members of the group `groupId`, ascending: the entities of
 * `world.store.live` carrying it as `groupId`, dead or not.
 */
function membersOf(world: World, groupId: EntityId): EntityId[] {
  const members: EntityId[] = [];
  for (const entity of world.store.live) {
    if (entity.groupId === groupId) members.push(entity.id);
  }
  return members;
}

/**
 * The order a stored list gives over `members` (ascending): the listed ids
 * that are members, first occurrence only, then the members the list lacks,
 * in ascending id. Entries that are not member ids are dropped.
 */
export function orderOverMembers(
  list: readonly unknown[] | undefined,
  members: readonly EntityId[],
): EntityId[] {
  if (list === undefined) return [...members];
  const memberSet = new Set<unknown>(members);
  const seen = new Set<EntityId>();
  const order: EntityId[] = [];
  for (const id of list) {
    if (typeof id !== "number" || !memberSet.has(id) || seen.has(id)) continue;
    seen.add(id);
    order.push(id);
  }
  for (const id of members) {
    if (!seen.has(id)) order.push(id);
  }
  return order;
}

/** True when `ids` is strictly ascending (an empty or one-id list is). */
export function isStrictlyAscending(ids: readonly EntityId[]): boolean {
  for (let i = 1; i < ids.length; i += 1) {
    if ((ids[i] as EntityId) <= (ids[i - 1] as EntityId)) return false;
  }
  return true;
}

/**
 * The record's group in Oolite's member order: `memberOrder` read over the
 * group's members (a member dead but not yet committed included), the members
 * it lacks appended in ascending id. Pure; a fresh array each call.
 */
export function groupOrderOf(world: World, record: GroupRecord): EntityId[] {
  return orderOverMembers(record.memberOrder, membersOf(world, record.id));
}

/** Store `order` on `record`: deleted when strictly ascending, else a fresh array. */
function storeOrder(record: GroupRecord, order: readonly EntityId[]): void {
  if (isStrictlyAscending(order)) delete record.memberOrder;
  else record.memberOrder = [...order];
}

/** `_members[index] = _members[--_count]` (`OOShipGroup.m:285`); nothing when absent. */
function swapRemove(order: EntityId[], id: EntityId): void {
  const index = order.indexOf(id);
  if (index < 0) return;
  const last = order.pop() as EntityId;
  if (index < order.length) order[index] = last;
}

/**
 * The removals of the commit (`dealloc`'s `removeShip:`, `ShipEntity.m:1044`,
 * after `Universe.m:5128-5135`): for each group with a record that has dead
 * members in `world.store.live`, its order is taken once as one working array,
 * each dead member is swapped out of it in ascending id, and the array is
 * stored once. The order is never re-derived between two leavers: an earlier
 * leaver is still a dead member of `store.live` and would come back. The
 * leavers' own `groupId` is left for the commit to remove. Call it before
 * `world.store.commit()`.
 */
export function leaveGroupsAtCommit(world: World): void {
  if (world.groups.length === 0) return;
  const leavers = new Map<EntityId, EntityId[]>();
  for (const entity of world.store.live) {
    if (!entity.dead || entity.groupId === NO_ENTITY) continue;
    const list = leavers.get(entity.groupId);
    if (list === undefined) leavers.set(entity.groupId, [entity.id]);
    else list.push(entity.id);
  }
  for (const [groupId, ids] of leavers) {
    const record = recordOf(world, groupId);
    if (record === undefined) continue;
    const order = groupOrderOf(world, record);
    for (const id of ids) swapRemove(order, id);
    storeOrder(record, order);
  }
}
