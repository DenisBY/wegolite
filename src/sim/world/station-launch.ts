// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The main station's launches (plan 25-14, D-01): the three launch rules of
 * Oolite's station, their shared counter and the launch queue.
 *
 * - `queuePolice` is `launchPolice` (`StationEntity.m:1311-1364`): up to four
 *   ships per call while fewer than `STATION_MAX_POLICE` (8) are out, each an
 *   `interceptor` when `(Ranrot() & 3) + 9 < techlevel`, else `police`.
 * - `queueDefender` is `launchDefenseShip` (`:1367-1459`): one ship while
 *   fewer than `STATION_MAX_DEFENSE_SHIPS` (3) are out, an `interceptor` when
 *   `(Ranrot() & 7) + 6 <= techlevel`, else `police`.
 * - `queuePatrol` (plan 26-11) is `launchPatrol` (`:1665-1712`): one ship
 *   while fewer than `STATION_MAX_POLICE` are out and the station has no
 *   patrol, on the defence rule's role draw.
 * - All three count into `World.station.launched`, Oolite's
 *   `defenders_launched`, when they queue a ship (`defenders_launched++`);
 *   only a docking (`addShipToStationCount:`, `:1066-1083`) or the drop of a
 *   queued ship that never launched (Oolite never counts it) lowers it, never
 *   a death.
 * - A queued police or defence ship goes to the front of
 *   `World.station.pending`, as `addShipToLaunchQueue:withPriority:YES` puts
 *   it (`DockEntity.m:790-802`), so the last queued leaves first; a patrol
 *   goes to the back (`withPriority:NO`). `releasePending` launches the first entry
 *   once per tick in the world step's departure phase, as the dock releases one
 *   ship per update (`DockEntity.m:1130-1145`), through `launchFromStation`, the
 *   one launch path, whose block keeps two launches at least 6 s apart.
 * - `queueTraffic` (plan 26-09, WORLD-19) is the repopulator's launch through
 *   `launchIndependentShip` (`StationEntity.m:1225-1295`, which the script's
 *   `launchShipWithRole` calls, `OOJSStation.m:589`): each ship of the group
 *   goes to the back of the queue, the mother first, then her escorts, which
 *   Oolite sets up while she is docked and so queues behind her
 *   (`ShipEntity.m:1751-1752`). An entry names its roll, its gate and the
 *   ship's place in the group; the release rebuilds the ship from those.
 *   Traffic never counts into `World.station.launched`.
 *
 * The station (`./station-responder.ts`) decides; `stationLaunchPort` is its
 * launch port on the world. Without the launch facts (traffic or the AI off)
 * there is no port, so nothing is queued or counted and such a world hashes as
 * before.
 *
 * The draws: Oolite's `Ranrot()` and the new ship's set-up draws come from one
 * global stream. Here each comes from the stateless "station" fork of the
 * world seed for `MAIN_STATION_ID`, mixed with the tick, a salt per use and
 * the queue position, so no existing stream moves and a snapshot replays the
 * same ships (T-25-39).
 */
import { dockInstruction } from "../ai/priority/state.js";
import type { RepopulationFacts, StationLaunchFacts } from "../npc/stats.js";
import { createRngState, forkSeed, mix32, rngNext } from "../rng.js";
import { createShipControl } from "./control-impl.js";
import {
  deferLaunch,
  holdLaunchesAfterAbort,
  launchFromStation,
} from "./departure.js";
import type { DockingPort, LaunchPlayer, LaunchRefusal } from "./departure.js";
import type { Entity } from "./entity.js";
import { ensureStationGroup } from "./group-members.js";
import {
  MAIN_STATION_ID,
  NO_ENTITY,
  PLAYER_ID,
  STATION_GROUP_ID,
} from "./ids.js";
import type { EntityId } from "./ids.js";
import {
  MAX_STATION_LAUNCHED,
  MAX_STATION_PENDING,
  MAX_STATION_TRAFFIC_PENDING,
  MAX_WORLD_GROUPS,
} from "./limits.js";
import { ESCORT_PRIMARY_ROLE } from "./population/escorts.js";
import type { GroupPlan } from "./population/groups.js";
import { roleExists } from "./population/kit.js";
import { STATION_PATROL_ROLE } from "./population/police.js";
import { planForGate } from "./population/repop-plans.js";
import { hasRoomFor } from "./population/repop-room.js";
import { repopStream } from "./population/repop-streams.js";
import { REPOPULATOR_GATES } from "./population/repop-table.js";
import {
  buildStationLaunchShip,
  buildStationPatrolShip,
  buildTrafficLaunchShip,
  insertGroupRecord,
} from "./population/spawn.js";
import type { PopulationDraws } from "./population/streams.js";
import { STATION_MAX_POLICE } from "./station-responder.js";
import type {
  StationDefenseAnswer,
  StationLaunchPort,
} from "./station-responder.js";
import type { WorldView } from "./view.js";
import { postAiEvent } from "./world.js";
import type {
  StationPending,
  StationPendingRole,
  StationTargetedLaunch,
  StationTrafficLaunch,
  World,
} from "./world.js";

/** Oolite's `max_defense_ships` default (`StationEntity.m:599`): `launchDefenseShip` returns at it. */
export const STATION_MAX_DEFENSE_SHIPS = 3;

/** The ships one `launchPolice` call queues at most (`StationEntity.m:1329`). */
const POLICE_PER_CALL = 4;

/** The salts of the stateless launch draws: one per use, so no two uses share a draw. */
const POLICE_ROLE_SALT = 1;
const DEFENCE_ROLE_SALT = 2;
const SHIP_SALT = 3;
const PATROL_ROLE_SALT = 4;

const U32_RANGE = 4_294_967_296;

/**
 * The main station's launch port on `world` for the evaluation or hit of
 * `tick` (plan 25-14), or undefined without the launch facts: then the
 * station decides and launches nothing.
 */
export function stationLaunchPort(
  world: World,
  view: WorldView,
  facts: StationLaunchFacts | undefined,
  tick: number,
): StationLaunchPort | undefined {
  if (facts === undefined) return undefined;
  return {
    launchPolice: (target) => {
      queuePolice(world, target, facts, tick);
    },
    launchDefenseShip: (target) =>
      queueDefender(world, view, target, facts, tick),
    launchPatrol: () => {
      queuePatrol(world, facts, tick);
    },
    patrolQueued: () => isPatrolQueued(world),
  };
}

/**
 * `launchPolice` (`StationEntity.m:1311-1364`): while fewer than
 * `STATION_MAX_POLICE` ships are out, up to four ships against `target`, each
 * counted and put in front of the queue. The role draw is
 * `(Ranrot() & 3) + 9 < techlevel` for an interceptor, a fresh draw each
 * iteration (keyed by the queue length before the call plus the iteration);
 * a role no record carries queues nothing (`newShipWithRole:` gives nil) and
 * the loop goes on with the next draw.
 * The responder calls this only with a live target below the cap (it handles
 * a lost one itself, `noteLostTarget`); at the cap the loop does not run.
 * The dockings are aborted after the loop, so also at the cap
 * (`abortAllDockings`, `:1364`). Returns the number queued.
 */
export function queuePolice(
  world: World,
  target: EntityId,
  facts: StationLaunchFacts,
  tick: number,
): number {
  let queued = 0;
  const base = pendingLength(world);
  for (
    let i = 0;
    i < POLICE_PER_CALL && world.station.launched < STATION_MAX_POLICE;
    i += 1
  ) {
    const draw = u32Draw(world, tick, POLICE_ROLE_SALT, base + i);
    const role: StationPendingRole =
      (draw & 3) + 9 < facts.techlevel ? "interceptor" : "police";
    if (!roleExists(facts.records, role)) continue;
    if (!enqueue(world, { kind: "police", role, target })) break;
    queued += 1;
  }
  abortAllDockings(world, tick);
  return queued;
}

/**
 * `launchDefenseShip` (`StationEntity.m:1367-1459`), in Oolite's order: the
 * role draw `(Ranrot() & 7) + 6 <= techlevel` for an interceptor; refused
 * while `STATION_MAX_DEFENSE_SHIPS` or more ships are out (police included,
 * the counter is shared); `targetLost` when `target` is not alive, so the
 * station runs `noteLostTarget`; refused when no record carries the role;
 * else one ship against `target`, counted and put in front of the queue, and
 * the dockings are aborted (`:1458`), which no refusal does.
 */
export function queueDefender(
  world: World,
  view: WorldView,
  target: EntityId,
  facts: StationLaunchFacts,
  tick: number,
): StationDefenseAnswer {
  const draw = u32Draw(world, tick, DEFENCE_ROLE_SALT, pendingLength(world));
  const role: StationPendingRole =
    (draw & 7) + 6 <= facts.techlevel ? "interceptor" : "police";
  if (world.station.launched >= STATION_MAX_DEFENSE_SHIPS) return "refused";
  if (target === NO_ENTITY || !view.isValid(target)) return "targetLost";
  if (!roleExists(facts.records, role)) return "refused";
  if (!enqueue(world, { kind: "defence", role, target })) return "refused";
  abortAllDockings(world, tick);
  return "queued";
}

/**
 * `launchPatrol` (`StationEntity.m:1665-1712`): one ship, counted and put at
 * the back of the queue (`withPriority:NO`), an interceptor when
 * `(Ranrot() & 7) + 6 <= techlevel`. No docking is aborted: only the police
 * and defence launches do that. Returns whether the ship was queued. Refused:
 *
 * - while a patrol waits in the queue or lives in the station's group. This
 *   is the script's check (`thinkStation`), made again so that no caller can
 *   queue a second patrol;
 * - while `MAX_STATION_PENDING` police, defence and patrol entries wait, the
 *   port's bound (FIDELITY E-384);
 * - while `STATION_MAX_POLICE` or more ships are out;
 * - without room for a ship more under the repopulation ceiling (D-01);
 * - when no record carries the role.
 *
 * A refused patrol is asked for again at the station's next calm evaluation.
 */
export function queuePatrol(
  world: World,
  facts: StationLaunchFacts,
  tick: number,
): boolean {
  const { station } = world;
  if (isPatrolQueued(world) || hasLivePatrol(world)) return false;
  if (isPendingFull(world)) return false;
  if (station.launched >= STATION_MAX_POLICE) return false;
  if (!hasRoomFor(world, 1)) return false;
  const draw = u32Draw(world, tick, PATROL_ROLE_SALT, pendingLength(world));
  const role: StationPendingRole =
    (draw & 7) + 6 <= facts.techlevel ? "interceptor" : "police";
  if (!roleExists(facts.records, role)) return false;
  station.pending = [...(station.pending ?? []), { kind: "patrol", role }];
  countLaunch(world);
  return true;
}

/** Whether a patrol waits in the launch queue. */
function isPatrolQueued(world: World): boolean {
  return world.station.pending?.some(({ kind }) => kind === "patrol") ?? false;
}

/** Whether a live ship of the station's group has the patrol role. */
function hasLivePatrol(world: World): boolean {
  return world.store.live.some(
    (ship) =>
      !ship.dead &&
      ship.groupId === STATION_GROUP_ID &&
      ship.role === STATION_PATROL_ROLE,
  );
}

/**
 * Queue the group repopulator gate `gate` planned in roll `roll`, one entry per
 * ship in the plan's order, at the back of the queue: `launchIndependentShip`
 * asks for no priority (`addShipToLaunchQueue:launchingShip withPriority:NO`,
 * `StationEntity.m:1288`; `DockEntity.m:790-802`). False, with nothing queued,
 * when the group would take the waiting traffic past
 * `MAX_STATION_TRAFFIC_PENDING`, the port's bound (Oolite's queue has none).
 */
export function queueTraffic(
  world: World,
  roll: number,
  gate: number,
  plan: GroupPlan,
): boolean {
  const pending = world.station.pending ?? [];
  const waiting = pending.filter(({ kind }) => kind === "traffic").length;
  if (waiting + plan.ships.length > MAX_STATION_TRAFFIC_PENDING) return false;
  const queued = plan.ships.map((_, member): StationTrafficLaunch => ({
    kind: "traffic",
    roll,
    gate,
    member,
  }));
  if (queued.length > 0) world.station.pending = [...pending, ...queued];
  return true;
}

/**
 * `abortAllDockings` (`DockEntity.m:89-127`) after a launch decision: every
 * live ship that holds docking instructions (the stand-in's approach queue,
 * E-265), in ascending id, is sent `stationWithdrewDockingClearance` (the
 * legacy `DOCKING_ABORTED` message is a cut: no legacy AI), and the launch
 * block moves to 6 s after `tick` (`last_launch_time = now`, `:126`), so the
 * first queued ship leaves 6 s after the decision. The instructions
 * themselves stay: Oolite's station forgets the ship (`shipsOnApproach`),
 * which the stand-in does not keep, and the ship's response drops its
 * docking station and reconsiders. `no_docking_while_launching` (`:93`), which
 * answers `TRY_AGAIN_LATER` to a new request while ships wait to launch, is
 * cut with the queue's other answers (E-265).
 */
function abortAllDockings(world: World, tick: number): void {
  const live = world.store.live;
  const n = live.length;
  for (let i = 0; i < n; i += 1) {
    const entity = live[i];
    if (entity === undefined || entity.dead || entity.ai === null) continue;
    if (dockInstruction(entity.ai) === null) continue;
    postAiEvent(world, {
      to: entity.id,
      name: "stationWithdrewDockingClearance",
    });
  }
  holdLaunchesAfterAbort(world, tick);
}

/**
 * The dock's release of one queued ship (`DockEntity.m:1130-1145`), once per
 * tick in the departure phase. Nothing without an entry or the port, and
 * nothing while the launch block lies ahead (the group record is not touched
 * then, so a waiting queue does not make and prune it every tick). A traffic
 * entry goes to `releaseTraffic`; any other needs the launch facts, and
 * without them stays. Otherwise the station's group record is made sure of
 * (`ensureStationGroup`; when it cannot be made, at `MAX_WORLD_GROUPS`, the
 * ship gets no group), the first entry's ship is built
 * (`buildStationLaunchShip`, or `buildStationPatrolShip` for a patrol) and
 * launched (`launchFromStation`):
 *
 * - launched: the entry leaves the queue, the ship takes its accuracy and,
 *   when the entry's target is still alive, that target (`addTarget:`; a
 *   patrol has none);
 * - a wait: the entry stays (the slot is blocked or occupied);
 * - refused at the entity cap (`storeFull`, `idExhausted`): the entry stays
 *   and the slot is blocked 2 s ahead (`deferLaunch`), so no spawn is tried
 *   before then;
 * - any other refusal, or no ship for the role: the entry leaves the queue,
 *   which could never launch it, and the counter goes down by one (floored
 *   at 0): Oolite counts only a ship that was built and fits the dock
 *   (`StationEntity.m:1344-1359`, `:1416-1428`).
 *
 * A record made for a launch that waits or is refused stays empty only until
 * the commit at the end of the same `stepWorld`, which prunes it.
 */
export function releasePending(
  world: World,
  port: DockingPort | undefined,
  player: LaunchPlayer,
  facts: StationLaunchFacts | undefined,
  tick: number,
  repopulation: RepopulationFacts | undefined,
): void {
  const pending = world.station.pending;
  const entry = pending?.[0];
  if (pending === undefined || entry === undefined) return;
  if (port === undefined) return;
  const blockedUntil = world.station.launchBlockedUntil;
  if (blockedUntil !== undefined && tick < blockedUntil) return;
  if (entry.kind === "traffic") {
    releaseTraffic(world, port, player, entry, tick, repopulation);
    return;
  }
  if (facts === undefined) return;
  const groupId = ensureStationGroup(world) ? STATION_GROUP_ID : NO_ENTITY;
  const draws = drawsOf(world, tick, SHIP_SALT, pending.length);
  const { records, systemIndex } = facts;
  const built =
    entry.kind === "patrol"
      ? buildStationPatrolShip(
          entry.role,
          records,
          systemIndex,
          draws,
          tick,
          groupId,
        )
      : buildStationLaunchShip(
          entry,
          records,
          systemIndex,
          draws,
          tick,
          groupId,
        );
  if (built === undefined) {
    dropUnlaunched(world);
    return;
  }
  const result = launchFromStation(world, port, player, built.init, tick);
  switch (result.kind) {
    case "wait":
      return;
    case "refused":
      if (isFullWorld(result.reason)) {
        deferLaunch(world, tick);
      } else {
        dropUnlaunched(world);
      }
      return;
    case "launched": {
      dropFirst(world);
      const ship = world.store.get(result.id);
      if (ship === undefined) return;
      ship.steer.accuracy = built.accuracy;
      if (entry.kind !== "patrol" && isAlive(world, entry.target)) {
        createShipControl(world, ship.id, tick).setTarget(
          ship.id,
          entry.target,
        );
      }
      return;
    }
  }
}

/** Whether a launch was refused at the entity cap, which another tick may lift. */
function isFullWorld(reason: LaunchRefusal): boolean {
  return reason === "storeFull" || reason === "idExhausted";
}

/**
 * The release of the traffic launch `entry` at the head of the queue (plan
 * 26-09). Its ship is rebuilt from the streams of its roll and gate, which
 * give the ship Oolite made when it queued it, and launched as a police ship
 * is; the counter, which never counted it, stays as it is in every case. The
 * repopulation ceiling is not asked again: the ship was counted when its
 * group was queued (D-01).
 *
 * The first ship of a group to launch founds its group record, and the
 * entries of its group still queued carry that id from then on. A freighter,
 * a courier or a smuggler leads the escort group `launchIndependentShip` gave
 * it (`StationEntity.m:1277-1281`); a pack's record is marked `addedAsGroup`,
 * for the `ShipGroup` the script puts its ships in
 * (`oolite-populator.js:2390-2400`). When the record is gone because every
 * ship that joined it is, the next one founds it anew; at `MAX_WORLD_GROUPS`
 * a ship launches without one. An escort belongs to its mother while she
 * lives. An escort still queued when its mother abandoned her ship launches
 * with no group and no owner and founds none: Oolite put it in her escort
 * group with her as owner when it was queued (`setUpOneEscort:`,
 * `ShipEntity.m:1748-1752`), and `abandonShip` took every escort out of that
 * group and made it its own owner (`:11609-11624`).
 *
 * A ship that can never launch leaves the queue, with its escorts if it has
 * any: Oolite sets escorts up only for a ship the dock has taken.
 */
function releaseTraffic(
  world: World,
  port: DockingPort,
  player: LaunchPlayer,
  entry: StationTrafficLaunch,
  tick: number,
  facts: RepopulationFacts | undefined,
): void {
  const plan = trafficPlan(world, entry, facts);
  const planned = plan?.ships[entry.member];
  if (facts === undefined || plan === undefined || planned === undefined) {
    dropFirst(world);
    return;
  }
  const released =
    planned.ownerIndex !== null && motherOf(world, entry)?.hulk === true;
  const joined = released ? NO_ENTITY : liveGroupOf(world, entry);
  const founds =
    !released &&
    planned.groupRecord &&
    joined === NO_ENTITY &&
    world.groups.length < MAX_WORLD_GROUPS;
  const built = buildTrafficLaunchShip(
    plan,
    entry.member,
    facts,
    repopStream(world.worldSeed, entry.roll, entry.gate, "cargo"),
    tick,
    {
      groupId: founds ? world.store.nextId : joined,
      ownerId:
        planned.ownerIndex === null ? NO_ENTITY : liveMotherOf(world, entry),
    },
  );
  if (built === undefined) {
    dropRefused(world, entry, plan);
    return;
  }
  const result = launchFromStation(world, port, player, built.init, tick);
  switch (result.kind) {
    case "wait":
      return;
    case "refused":
      if (isFullWorld(result.reason)) {
        deferLaunch(world, tick);
      } else {
        dropRefused(world, entry, plan);
      }
      return;
    case "launched": {
      dropFirst(world);
      const ship = world.store.get(result.id);
      if (ship !== undefined) ship.steer.accuracy = built.accuracy;
      if (!founds) return;
      insertGroupRecord(
        world,
        result.id,
        result.id,
        planned.leaderIndex === null,
      );
      const { pending } = world.station;
      if (pending === undefined) return;
      world.station.pending = pending.map((other) =>
        isOfGroup(other, entry) ? { ...other, group: result.id } : other,
      );
      return;
    }
  }
}

/**
 * The group `entry` is a ship of, as its gate planned it; undefined without
 * the facts, and for a gate whose group enters elsewhere, which only a forged
 * entry names.
 */
function trafficPlan(
  world: World,
  { roll, gate }: StationTrafficLaunch,
  facts: RepopulationFacts | undefined,
): GroupPlan | undefined {
  if (facts === undefined) return undefined;
  if (REPOPULATOR_GATES[gate]?.place !== "station") return undefined;
  return planForGate(facts, world.worldSeed, roll, gate);
}

/** The group `entry`'s launched ships founded, or `NO_ENTITY` without one in the world. */
function liveGroupOf(world: World, entry: StationTrafficLaunch): EntityId {
  const founded = world.groups.find(({ id }) => id === entry.group);
  return founded?.id ?? NO_ENTITY;
}

/**
 * The mother of the queued escort `entry` while she is in the world, else
 * undefined. She founded the group, unless she died before any escort left:
 * then an escort did.
 */
function motherOf(
  world: World,
  entry: StationTrafficLaunch,
): Entity | undefined {
  if (entry.group === undefined) return undefined;
  const founder = world.store.get(entry.group);
  if (founder === undefined || founder.dead) return undefined;
  return founder.role === ESCORT_PRIMARY_ROLE ? undefined : founder;
}

/**
 * The mother of the queued escort `entry` while she is alive and crewed, else
 * `NO_ENTITY`: a hulk released her escorts, the queued ones included
 * (`abandonShip`, `ShipEntity.m:11609-11624`).
 */
function liveMotherOf(world: World, entry: StationTrafficLaunch): EntityId {
  const mother = motherOf(world, entry);
  return mother === undefined || mother.hulk ? NO_ENTITY : mother.id;
}

/** Remove the first queued launch, `entry`, and the escorts it leads in `plan`. */
function dropRefused(
  world: World,
  entry: StationTrafficLaunch,
  plan: GroupPlan,
): void {
  dropFirst(world);
  const rest = world.station.pending?.filter(
    (other) =>
      !isOfGroup(other, entry) ||
      plan.ships[other.member]?.ownerIndex !== entry.member,
  );
  setPending(world, rest ?? []);
}

/** Whether `other` is a queued ship of the group `entry` is one of. */
function isOfGroup(
  other: StationPending,
  entry: StationTrafficLaunch,
): other is StationTrafficLaunch {
  return (
    other.kind === "traffic" &&
    other.roll === entry.roll &&
    other.gate === entry.gate
  );
}

/** The number of queued launches. */
function pendingLength(world: World): number {
  return world.station.pending?.length ?? 0;
}

/**
 * Put `entry` in front of the queue and count it (saturating at
 * `MAX_STATION_LAUNCHED`). False, with nothing written, when the queue holds
 * `MAX_STATION_PENDING` police, defence or patrol entries already; queued
 * traffic (plan 26-07) never counts, so it never refuses a police launch. Play gets there too: a docking
 * police ship (patrol police included) or defence ship lowers the counter
 * (`countDockedShip`) while queued launches still wait, so the counter's
 * caps do not bound the queue. The launch is then dropped, where Oolite's
 * queue has no cap (FIDELITY E-384).
 */
function enqueue(world: World, entry: StationTargetedLaunch): boolean {
  if (isPendingFull(world)) return false;
  const { station } = world;
  station.pending = [entry, ...(station.pending ?? [])];
  countLaunch(world);
  return true;
}

/** Whether `MAX_STATION_PENDING` police, defence and patrol entries wait. */
function isPendingFull(world: World): boolean {
  let bounded = 0;
  for (const queued of world.station.pending ?? []) {
    if (queued.kind !== "traffic") bounded += 1;
  }
  return bounded >= MAX_STATION_PENDING;
}

/** Count one queued launch, saturating at `MAX_STATION_LAUNCHED`. */
function countLaunch(world: World): void {
  const { station } = world;
  station.launched = Math.min(MAX_STATION_LAUNCHED, station.launched + 1);
}

/**
 * Remove the first queued launch, which never left, and uncount it (floored
 * at 0, as a docking lowers it).
 */
function dropUnlaunched(world: World): void {
  dropFirst(world);
  world.station.launched = Math.max(0, world.station.launched - 1);
}

/** Remove the first queued launch. */
function dropFirst(world: World): void {
  setPending(world, world.station.pending?.slice(1) ?? []);
}

/** Make `pending` the queue; an emptied queue is absent. */
function setPending(world: World, pending: StationPending[]): void {
  if (pending.length === 0) {
    delete world.station.pending;
  } else {
    world.station.pending = pending;
  }
}

/**
 * Whether `id` is alive for a launched ship to take as its target: the player
 * always (a queue is released only in a world, which exists only while the
 * player is out of the station), a ship while it is live.
 */
function isAlive(world: World, id: EntityId): boolean {
  if (id === PLAYER_ID) return true;
  const entity = world.store.get(id);
  return entity !== undefined && !entity.dead;
}

/** The stateless launch stream of `tick`, `salt` and `position`. */
function launchSeed(
  world: World,
  tick: number,
  salt: number,
  position: number,
): number {
  const station = forkSeed(world.worldSeed, MAIN_STATION_ID, "station");
  return mix32(mix32(mix32(station, tick >>> 0), salt), position >>> 0);
}

/** One draw of the launch stream as Oolite's `Ranrot()`: an unsigned 32-bit integer. */
function u32Draw(
  world: World,
  tick: number,
  salt: number,
  position: number,
): number {
  const state = createRngState(launchSeed(world, tick, salt, position));
  return Math.floor(rngNext(state) * U32_RANGE) >>> 0;
}

/** The launch stream as the populator's draws: one stream whatever the tag. */
function drawsOf(
  world: World,
  tick: number,
  salt: number,
  position: number,
): PopulationDraws {
  const state = createRngState(launchSeed(world, tick, salt, position));
  return {
    next: () => rngNext(state),
    nextU32: () => rngNext(state) * U32_RANGE,
  };
}
