// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Oolite's group member order, and the one writer of group membership (owner
 * decision of 2026-12-05, "as in Oolite"; plan 23.1-23; pin 7437f22).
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
 * - A group change (`setGroup:`, `ShipEntity.m:5975-5989`; JS `ship.group =
 *   x`) removes the ship from its old group at once, then appends it to the
 *   new one; a live leave (JS `group.removeShip`, `OOJSShipGroup.m:318`;
 *   `ship.group = null`; `configurationLeaveEscortGroup`,
 *   `oolite-priorityai.js:4821-4832`; `behaviourEnterWitchspace`'s left-behind
 *   branch, :3028-3029; `behaviourBecomeInactiveThargon`, :2860) removes it at
 *   once. Wegolite's `addGroupMember` does both, the leave with `NO_ENTITY`,
 *   and a spawn into a group that stores an order appends through
 *   `appendToGroupOrder`. The leave half has three callers: `offerEscort` at
 *   the `MAX_WORLD_GROUPS` edge, `dockEscortsFor` (`./requests.ts`, the
 *   engine's `dockEscorts`, `ShipEntity.m:12105-12135`, each escort
 *   `setGroup:nil` and its owner reset; quick task 261209-mow), and
 *   `abandonShip` (`./abandon.ts`, :11605-11624, Phase 32). A leader that
 *   leaves keeps its id in the record, which reads as no leader while the
 *   ship is out of the group (`groupLeader`, `./view.ts`; `setGroup:`'s
 *   `setLeader:nil`, :5979-5980, and `OOShipGroup.m:277-278`). A live
 *   ship's own leave from the AI (`configurationLeaveEscortGroup` is
 *   unreachable, JS `group.removeShip` has no port) and the other engine
 *   leave (the scan-class check of an escort group, :2438-2443) have no
 *   caller today: a future one goes through `addGroupMember`
 *   (`tests/guards/group-membership.test.ts`).
 * - Oolite's escort group is an `OOShipGroup` too, the same one as the
 *   mother's group when the mother has no other group (`acceptAsEscort:`,
 *   `ShipEntity.m:11960-11961`); `escortsOf` (`./escort-order.ts`) reads the
 *   escorts in the mother's group order. A mother whose escort group is apart
 *   from its group (a ship that did not found its group, or the founder of a
 *   group added as one, `GroupRecord.addedAsGroup`, plan 25-12) has a second
 *   group in Oolite: an escort it accepts is a member of both
 *   (`:11959-11963`). Wegolite keeps one `groupId` per ship and reads the
 *   escort group from `ownerId`, in join order (`escortsOf`); a member of the
 *   mother's group that joins it moves to the end of that group
 *   (`rejoinGroupAtEnd`).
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
 * - A mother whose group is its own escort group is not told apart in the
 *   merged model (FIDELITY E-206), so `setGroup:`'s skip of that removal
 *   (`ShipEntity.m:5978`) has no counterpart and the general rule applies;
 *   the old group's leader stays as written on a group change and reads as
 *   none while it is out of the group, where Oolite keeps it for an escort
 *   group (FIDELITY E-301).
 * - E-206's merge: a mother whose group also holds pack followers or another
 *   mother's escorts reads its escorts as their subsequence of the one merged
 *   array, where Oolite keeps a separate escort array; the two can differ
 *   after a removal whose swap moves a ship of the other kind.
 *
 * Every function is total and never throws.
 */

import { NO_ENTITY, STATION_GROUP_ID } from "./ids.js";
import type { EntityId } from "./ids.js";
import { MAX_WORLD_GROUPS } from "./limits.js";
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
  let previous: EntityId | undefined;
  for (const id of ids) {
    if (previous !== undefined && id <= previous) return false;
    previous = id;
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
  const last = order.pop();
  if (last !== undefined && index < order.length) order[index] = last;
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

/**
 * Oolite's `setGroup:` (`ShipEntity.m:5975-5989`) for the live ship `id`: the
 * one writer of an existing entity's group. Nothing when the ship already
 * carries `groupId`, for an unknown or dead id, or for a group id no record
 * has (it never creates a record; its callers do).
 *
 * Both working arrays are taken before any write, while the ship still
 * carries its old `groupId`: the order is derived from `groupId`, so a
 * `groupId` written first would drop the ship from the old array before its
 * swap and place it by id, not last, in a new group with no stored order. The
 * ship is swapped out of its old group's array at once and its `ownerId`
 * cleared, Wegolite's form of `removeShip:`'s `[ship setOwner:ship]`
 * (`OOShipGroup.m:268-296`, :289-290); the old record's `leader` stays as
 * written (FIDELITY E-301). It is then appended to the new array (`addShip:`,
 * :247-266), its `groupId` written, and both arrays stored, each only when not
 * ascending, so a join of an id above every member of an ascending group
 * stores nothing. A ship with no group before a join keeps its `ownerId`; the
 * callers set a new owner after the call.
 *
 * With `groupId` `NO_ENTITY` it is the leave half, Oolite's `setGroup:nil`: a
 * grouped ship is swapped out, its `ownerId` cleared and its `groupId` set to
 * `NO_ENTITY`; a ship with no group is left as it is.
 */
export function addGroupMember(
  world: World,
  groupId: EntityId,
  id: EntityId,
): void {
  const entity = world.store.get(id);
  if (entity === undefined || entity.groupId === groupId) return;
  const newRecord = recordOf(world, groupId);
  if (groupId !== NO_ENTITY && newRecord === undefined) return;
  const oldRecord = recordOf(world, entity.groupId);
  const oldOrder =
    oldRecord === undefined ? undefined : groupOrderOf(world, oldRecord);
  const newOrder =
    newRecord === undefined ? undefined : groupOrderOf(world, newRecord);
  if (oldOrder !== undefined) {
    swapRemove(oldOrder, id);
    entity.ownerId = NO_ENTITY;
  }
  newOrder?.push(id);
  entity.groupId = groupId;
  if (oldRecord !== undefined && oldOrder !== undefined) {
    storeOrder(oldRecord, oldOrder);
  }
  if (newRecord !== undefined && newOrder !== undefined) {
    storeOrder(newRecord, newOrder);
  }
}

/**
 * `acceptAsEscort:`'s two moves for the live ship `id` that is already a
 * member of the group `groupId` of a mother whose escort group is apart
 * (plan 25-12, `ShipEntity.m:11959-11963`): `setGroup:escortGroup` swaps it
 * out of that group (`OOShipGroup.m:285`) and `[[self group] addShip:]`
 * appends it again (:247-266), so it comes last. The order is stored only when
 * not ascending; the ship's `groupId` and `ownerId` are left to the caller.
 * Nothing for an unknown record, or a ship that is not a member.
 */
export function rejoinGroupAtEnd(
  world: World,
  groupId: EntityId,
  id: EntityId,
): void {
  const record = recordOf(world, groupId);
  if (record === undefined) return;
  if (world.store.get(id)?.groupId !== groupId) return;
  const order = groupOrderOf(world, record);
  swapRemove(order, id);
  order.push(id);
  storeOrder(record, order);
}

/**
 * Make sure the main station's group record `{ id: 3, leader: 3 }` exists
 * (plan 25-12, `oolite-populator.js:2090-2091`): Oolite's
 * `system.mainStation.group` lives as long as the station, while Wegolite's
 * record is pruned with the group's last ship (`pruneEmptyGroups`), so each
 * writer that puts a ship into group 3 (the station patrol's spawn; the
 * launches of plan 25-14) calls this first. True when the record exists
 * afterwards; a missing record is inserted in front, where the ascending order
 * puts id 3, as a fresh array. False only when it is missing and the world
 * already holds `MAX_WORLD_GROUPS` records: then nothing is written. A record
 * that exists is left as it is, array identity included.
 */
export function ensureStationGroup(world: World): boolean {
  if (recordOf(world, STATION_GROUP_ID) !== undefined) return true;
  if (world.groups.length >= MAX_WORLD_GROUPS) return false;
  world.groups = [
    { id: STATION_GROUP_ID, leader: STATION_GROUP_ID },
    ...world.groups,
  ];
  return true;
}

/**
 * A spawn's join (`addShip:` at the spawn): the new entity `id` is appended to
 * the stored order of the group `groupId`, so the full-list invariant of
 * `memberOrder` holds. Nothing when the record stores no order (the new id is
 * the highest, so ascending order already places it last), for `NO_ENTITY`,
 * for an id no record has, or when the list already holds `id`.
 */
export function appendToGroupOrder(
  world: World,
  groupId: EntityId,
  id: EntityId,
): void {
  const record = recordOf(world, groupId);
  if (record?.memberOrder === undefined) return;
  if (record.memberOrder.includes(id)) return;
  record.memberOrder = [...record.memberOrder, id];
}
