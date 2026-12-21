// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The group requests of Oolite's priority AI (Phase 23, plan 23-35): the help
 * call (`requestHelpFromGroup`), the distress call
 * (`broadcastDistressMessage`), the escort offer (`offerToEscort`) and the
 * escort release at docking (`dockEscorts`, quick task 261209-mow), as the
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
 * capacity are the answers the actor's think sees. The escort release needs
 * no view: it reads the mother's escorts from the store (`escortIdsOf`).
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
  dockInstruction,
  foundTarget,
  launchEndTick,
  messageExpiryTick,
  primaryAggressor,
  setFoundTarget,
  setMaxEscorts,
} from "../ai/priority/state.js";
import { TICKS_PER_SECOND } from "../ai/time.js";
import { markOffender, mayBeMarkedAsOffender } from "../law/legal-status.js";
import { targetBody } from "../npc/target.js";
import { createRngState, rngNext } from "../rng.js";
import type { Entity } from "./entity.js";
import { escortIdsOf } from "./escort-order.js";
import { addGroupMember, rejoinGroupAtEnd } from "./group-members.js";
import type { EntityId } from "./ids.js";
import { MAIN_STATION_ID, NO_ENTITY, STATION_GROUP_ID } from "./ids.js";
import { MAX_ESCORT_SLOT, MAX_WORLD_GROUPS } from "./limits.js";
import type { WorldView } from "./view.js";
import { escortGroupIsApart, shipGroupOf, shipGroupShips } from "./view.js";
import { postAiEvent } from "./world.js";
import type { World } from "./world.js";

/**
 * Whether `ship`'s escort group is a group of its own, apart from its group
 * (`[ship escortGroup] != [ship group]` with more than one ship,
 * `ShipEntityAI.m:337`). Wegolite has no separate escort-group object: a
 * ship's escort group is the ship and the live ships it owns (`escortsOf`).
 * The escort group is apart from the group by the shared rule
 * `escortGroupIsApart` (`./view.ts`, plan 25-12): for a ship that did not
 * found its group, and for the founder of a group added as one (a patrol
 * leader); a founder of any other group has its escort group as its group
 * (`setUpEscorts`, `src/sim/world/population/escorts.ts`, and the escort
 * offer's adoption, `offerEscort`). The escort count clause stays: an escort
 * group of the ship alone is never apart here (`count > 1`).
 */
function hasSeparateEscortGroup(ship: Entity, view: WorldView): boolean {
  return (
    escortGroupIsApart(view, ship.id) && view.escortsOf(ship.id).length > 0
  );
}

/**
 * `groupAttackTarget` (`ShipEntityAI.m:315-348`), which the JS
 * `requestHelpFromGroup` runs: nothing without a valid primary target
 * (`primaryTarget`, `ShipEntity.m:8718-8735`; the rule of `targetBody`); a
 * requester without a group gets `helpRequestReceived(a = requester, b =
 * target)` itself (`:324-330`); a grouped one posts it to every live member of
 * its group in the group's order (`shipGroupShips` over `shipGroupOf`, plan
 * 25-12: a wingman's group is its leader's escort group, any other ship's its
 * record's members in Oolite's order), itself at its own position, and after
 * each member whose separate escort group holds more than one ship, to that
 * member's escorts, leader excluded, in escort order (`:332-346`). So from
 * the leader of a patrol, or from one of its wingmen, each wingman gets it
 * twice. The found target `:326`, `:333` and `:342` set is plan 23-11's
 * engine effect at the delivery of each event; the plist-only
 * `GROUP_ATTACK_TARGET` message has no consumer.
 *
 * The member list is read once, before the first post, as Oolite's
 * `mutationSafeEnumerator` copies the group; a ship that is dead by the time
 * its position comes gets nothing.
 *
 * The main station (plan 25-13) is known on both sides. As a recipient it
 * gets the event like any member (its group, `STATION_GROUP_ID`, lists it
 * first, `groupMemberIdsOf`). As the requester, outside the store, its
 * primary target is its record's live target (`World.station.target`), and
 * its group is group 3, so the request goes to every member of that group,
 * the station included, and to the station alone when the group has no ship.
 */
export function postHelpRequest(
  world: World,
  view: WorldView,
  requester: EntityId,
): void {
  const targetId = requestTarget(world, view, requester);
  if (targetId === NO_ENTITY) return;
  const post = (to: EntityId): void => {
    if (to !== MAIN_STATION_ID && world.store.get(to) === undefined) return;
    postAiEvent(world, {
      to,
      name: "helpRequestReceived",
      a: requester,
      b: targetId,
    });
  };
  const members =
    requester === MAIN_STATION_ID
      ? view.groupMembers(STATION_GROUP_ID)
      : shipGroupShips(view, shipGroupOf(view, requester));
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
 * The requester's valid primary target (`primaryTarget`,
 * `ShipEntity.m:8718-8735`): a stored ship's by `targetBody`, the main
 * station's from its record while the view sees it; `NO_ENTITY` otherwise.
 */
function requestTarget(
  world: World,
  view: WorldView,
  requester: EntityId,
): EntityId {
  if (requester === MAIN_STATION_ID) {
    const target = world.station.target;
    return target !== undefined && target !== requester && view.isValid(target)
      ? target
      : NO_ENTITY;
  }
  const self = world.store.get(requester);
  if (self === undefined) return NO_ENTITY;
  return targetBody(self, view)?.id ?? NO_ENTITY;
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
 *   unpowered scan, and a wreck and a missile have none. Of the statics, the
 *   main station has a crew (`StationEntity.m:645-646`) and hears the call
 *   (plan 25-13); the buoys have none.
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
    if (id !== MAIN_STATION_ID && world.store.get(id)?.kind !== "ship") {
      continue;
    }
    postAiEvent(world, {
      to: id,
      name: "distressMessageReceived",
      a: aggressor,
      b: sender,
    });
  }
}

/** The role category of an escort (`isEscort`, `ShipEntity.m:6368-6371`). */
const ESCORT_CATEGORY = "oolite-escort";

/**
 * `canAcceptEscort:` (`ShipEntity.m:11905-11924`), clause by clause in the
 * C's order: the mother holds docking instructions (its `dock` slot carries a
 * stage: plan 23-08's `dockInstruction` returns one; a docking station id
 * alone does not count, `:11907`); the scan classes differ (`:11911`); a
 * clean mother meets an offerer with a bounty (`:11915`); the mother is an
 * escort by primary role, or the offerer is not (`:11919-11922`).
 */
function canAcceptEscort(
  view: WorldView,
  mother: Entity,
  offerer: Entity,
): boolean {
  if (mother.ai !== null && dockInstruction(mother.ai) !== null) return false;
  if (mother.scanClass !== offerer.scanClass) return false;
  if (mother.bounty === 0 && offerer.bounty !== 0) return false;
  if (view.shipInRoleCategory(mother.id, ESCORT_CATEGORY)) return false;
  return view.shipInRoleCategory(offerer.id, ESCORT_CATEGORY);
}

/** `MAX_ESCORTS` (`ShipEntity.h:76`): Wegolite's 16 formation slots. */
const MAX_ESCORTS = MAX_ESCORT_SLOT + 1;

/**
 * The primary roles whose ship takes a full set of escorts though its record
 * gives it none, "the system's patrols" of `acceptAsEscort:`
 * (`ShipEntity.m:11949-11953`). Its third one, a Thargoid mothership, is in no
 * system here.
 */
const PATROL_LEADER_ROLES: readonly string[] = ["police", "hunter"];

/**
 * The number of escorts `mother` takes (`_maxEscortCount`,
 * `ShipEntity.m:11949-11954`). A patrol leader with none is given `MAX_ESCORTS`
 * at its first offer and keeps it whatever role it takes later, so the count is
 * written to its AI component, as Oolite writes the ship's.
 */
function escortCapacity(view: WorldView, mother: Entity): number {
  const count = view.maxEscorts(mother.id);
  if (count === 0 && PATROL_LEADER_ROLES.includes(mother.role)) {
    if (mother.ai !== null) setMaxEscorts(mother.ai, MAX_ESCORTS);
    return MAX_ESCORTS;
  }
  return Math.min(count, MAX_ESCORTS);
}

/**
 * The answer of `acceptAsEscort:` (`ShipEntity.m:11926-11983`) before the
 * offerer joins: "refused", "member" (already in the mother's escort group,
 * `:11946-11947`) or "accept". Its one write is the count of a patrol leader
 * (`escortCapacity`).
 */
function acceptance(
  world: World,
  view: WorldView,
  offerer: Entity,
  motherId: EntityId,
  tick: number,
): "refused" | "member" | "accept" {
  // Can't pair with self (`:11929-11930`).
  if (motherId === offerer.id) return "refused";
  // In flight (`:11933`): live, not retired, and not launching (plan 23-18's
  // launch end, read through plan 23-08's engine-side accessor). The AI stack
  // depth test (`:11938`) concerns plist AIs and never refuses a JS-AI mother.
  const mother = world.store.get(motherId);
  if (mother === undefined) return "refused";
  if (mother.ai !== null && launchEndTick(mother.ai) > tick) return "refused";
  if (!canAcceptEscort(view, mother, offerer)) return "refused";
  const escorts = view.escortsOf(motherId);
  if (escorts.includes(offerer.id)) return "member";
  return escorts.length < escortCapacity(view, mother) ? "accept" : "refused";
}

/**
 * "copy legal status across" (`suggestEscortTo:`, `ShipEntityAI.m:650-657`): a
 * clean escort of an offender is marked by `1 | (ranrot_rand() & 15)`, an odd
 * value from 1 to 15, through `markAsOffender:`, which refuses a police ship
 * after the draw (`mayBeMarkedAsOffender`). A clean mother or an offerer with a
 * status of its own takes no draw.
 *
 * The draw is the engine's, so it comes from the offerer's own combat stream:
 * the offer runs inside the offerer's think, whose `invoke` writes the "ai"
 * stream back afterwards.
 */
function shareLegalStatus(mother: Entity, offerer: Entity): void {
  if (mother.bounty <= 0 || offerer.bounty > 0) return;
  const stream = createRngState(offerer.rng.combat);
  const extra = 1 | Math.floor(rngNext(stream) * 16);
  offerer.rng.combat = stream.s;
  if (mayBeMarkedAsOffender(offerer.scanClass)) {
    offerer.bounty = markOffender(offerer.bounty, extra);
  }
}

/**
 * The lowest formation slot from 0 to `MAX_ESCORT_SLOT` that no live escort
 * of `mother` holds (Wegolite's fixed slots, plan 14-19); -1 when all are
 * held, which the capacity test makes unreachable.
 */
function freeEscortSlot(
  world: World,
  view: WorldView,
  mother: EntityId,
): number {
  const held = new Set(
    view.escortsOf(mother).map((id) => world.store.get(id)?.steer.escortSlot),
  );
  for (let slot = 0; slot <= MAX_ESCORT_SLOT; slot += 1) {
    if (!held.has(slot)) return slot;
  }
  return -1;
}

/**
 * A mother with no group adopts its escort group (`[self setGroup:
 * escortGroup]`, `ShipEntity.m:11960-11961`): it joins the group of its own
 * id through `addGroupMember` (`./group-members.ts`), with a `{ id, leader }`
 * record in `World.groups` in ascending order. In a fresh record the mother
 * is the first member, as Oolite's `escortGroup` getter adds its leader
 * through `setLeader:` before any escort (`ShipEntity.m:5992-5997`,
 * `OOShipGroup.m:159-167`); in a reused record it is appended after the
 * members already there (Oolite's member order, plan 23.1-23).
 * When a record of that id already exists it is reused with the mother as its
 * leader and without an `addedAsGroup` mark (an adopted escort group is the
 * mother's group, plan 25-12; since Phase 32 a record can also name a live
 * ship that has left it, an abandoned leader, whose leader then reads as
 * none), never inserted twice (the sanitiser keeps only the first record of
 * an id, `./sanitize.ts`); only a group the mother founded and left while it
 * lives on can hold that id, which no Phase 23 writer makes. With
 * `MAX_WORLD_GROUPS` records and none of that id, no group is made and the
 * mother stays without one, a bound Oolite lacks and Phase 23 cannot reach.
 */
function adoptEscortGroup(world: World, mother: Entity): void {
  if (mother.groupId !== NO_ENTITY) return;
  const existing = world.groups.find((record) => record.id === mother.id);
  if (existing !== undefined) {
    existing.leader = mother.id;
    delete existing.addedAsGroup;
  } else if (world.groups.length < MAX_WORLD_GROUPS) {
    world.groups = [...world.groups, { id: mother.id, leader: mother.id }].sort(
      (a, b) => a.id - b.id,
    );
  } else {
    return;
  }
  addGroupMember(world, mother.id, mother.id);
}

/**
 * `offerToEscort(mother)`: `suggestEscortTo:` (`ShipEntityAI.m:641-675`)
 * through `acceptAsEscort:` (`ShipEntity.m:11926-11983`) and
 * `canAcceptEscort:` (`:11905-11924`), returning Oolite's boolean
 * (`OOJSShip.m:3294-3311`). The live ship `offerer` asks `mother` at `tick`.
 *
 * - Refused (false, no event): itself; a mother not in flight; any clause of
 *   `canAcceptEscort:`; a full escort group. On a refusal Oolite sets the
 *   offerer's owner to itself (`setOwner:self`, `:671`) and leaves its groups
 *   alone; Wegolite's `ownerId` is also the escort-group membership, so it is
 *   cleared only when the owner is no longer a live ship and a live owner is
 *   kept (a recorded difference, out of reach in Phase 23). No
 *   `escortRejected` is posted (`:673`): no priority-AI response listens
 *   (`oolite-priorityai.js:4895-4898`).
 * - Already in the escort group: true with no event (`:11946-11947`), before
 *   the capacity test. The mother's status is shared here too, because
 *   `suggestEscortTo:` goes on from every YES (`shareLegalStatus`).
 * - Accepted: first, before any event, the three fields that make the
 *   offerer the mother's escort in Wegolite's model (round-3 R3-M3; Oolite
 *   adds it to the escort group before the events, `:11959`, and sets the
 *   owner after them, `ShipEntityAI.m:659-660`, which no handler in the reach
 *   reads): after a mother with no group adopted its escort group, the
 *   offerer joins the mother's group through `addGroupMember`, appended last
 *   in Oolite's member order (plan 23.1-23); at the `MAX_WORLD_GROUPS` edge,
 *   where the mother stays without a group, that is the leave half, which
 *   takes the offerer out of its own group. A group change clears the
 *   offerer's owner (`removeShip:`, `OOShipGroup.m:289-290`), so the owner is
 *   written after it, as Oolite's `setOwner:mother` follows `setGroup:`:
 *   `ownerId` the mother, `steer.escortSlot` the lowest free slot. An offerer
 *   that is already a member of the group of a mother whose escort group is
 *   apart (a patrol ship joining its leader, plan 25-12) is swapped out of
 *   that group and appended again (`rejoinGroupAtEnd`): Oolite moves it to the
 *   escort group and adds it to the mother's group anew (`:11959-11963`), so
 *   it is a member of both. The mother's
 *   legal status is shared between the two (`shareLegalStatus`), as Oolite
 *   does it before `setOwner:` (`ShipEntityAI.m:650-659`). Then
 *   `shipAcceptedEscort(a = offerer)` to the mother (queued) and
 *   `escortAccepted(a = mother)` to the offerer, delivered at the call when
 *   its module drains after its think (D-21, `:11971-11972`); true.
 *
 * Recorded, not ported: the mother's `cruiseSpeed` write (`:11965-11967`) has
 * no reader in the priority reach (the JS `cruiseSpeed()` computes its own,
 * `oolite-priorityai.js:729-760`). The two-group case (`:11962-11963`) is
 * ported (plan 25-12): the offerer keeps one `groupId`, the mother's, and is
 * read as a member of the mother's escort group too (`shipGroupOf`,
 * `./view.ts`).
 */
export function offerEscort(
  world: World,
  view: WorldView,
  offerer: EntityId,
  mother: EntityId,
  tick: number,
): boolean {
  const self = world.store.get(offerer);
  if (self === undefined) return false;
  const answer = acceptance(world, view, self, mother, tick);
  const motherShip = world.store.get(mother);
  if (answer === "member") {
    if (motherShip !== undefined) shareLegalStatus(motherShip, self);
    return true;
  }
  const slot = freeEscortSlot(world, view, mother);
  if (answer === "refused" || motherShip === undefined || slot < 0) {
    if (world.store.get(self.ownerId)?.kind !== "ship") {
      self.ownerId = NO_ENTITY;
    }
    return false;
  }
  const rejoin =
    self.groupId !== NO_ENTITY &&
    self.groupId === motherShip.groupId &&
    escortGroupIsApart(view, mother);
  adoptEscortGroup(world, motherShip);
  if (rejoin) rejoinGroupAtEnd(world, motherShip.groupId, offerer);
  else addGroupMember(world, motherShip.groupId, offerer);
  shareLegalStatus(motherShip, self);
  self.ownerId = mother;
  self.steer.escortSlot = slot;
  postAiEvent(world, { to: mother, name: "shipAcceptedEscort", a: offerer });
  postAiEvent(world, { to: offerer, name: "escortAccepted", a: mother });
  return true;
}

/**
 * The engine's `dockEscorts` for the live ship `mother`
 * (`ShipEntity.m:12104-12136`; quick task 261209-mow): her escorts are
 * released to dock on their own.
 *
 * The escort ids are taken first, in `escortsOf` order: Oolite walks a copy
 * (`escortArray`, "because escorts may be mutated", `:12113-12114`). For the
 * escort at index `i`: one that is a member of the mother's group leaves it
 * through `addGroupMember` (`[escort setGroup:nil]`, `:12119-12120`), an owner
 * that still names the mother is cleared (`setOwner:escort`, `:12121-12122`),
 * then `escortDock` is posted with `n` = `i * 3 + 1.5` as a float (`:12116`,
 * `:12130`), the delay the JS handler ignores (`oolite-priorityai.js:6081-6084`).
 * Nothing is written on the mother: her escorts are derived from `ownerId`, so
 * she has none afterwards (`_escortGroup = nil`, `:12133-12135`). An escort's
 * formation slot is left as it is (`offerEscort` writes it on a later join).
 * A mother the store no longer holds changes nothing.
 */
export function dockEscortsFor(world: World, mother: EntityId): void {
  const motherShip = world.store.get(mother);
  if (motherShip === undefined) return;
  const motherGroup = motherShip.groupId;
  escortIdsOf(world, mother).forEach((id, i) => {
    const escort = world.store.get(id);
    if (escort === undefined) return;
    if (escort.groupId !== NO_ENTITY && escort.groupId === motherGroup) {
      addGroupMember(world, NO_ENTITY, id);
    }
    if (escort.ownerId === mother) escort.ownerId = NO_ENTITY;
    postAiEvent(world, {
      to: id,
      name: "escortDock",
      n: Math.fround(i * 3 + 1.5),
    });
  });
}
