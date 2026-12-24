// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The launch of a missile (Phase 35, AI-06): Oolite's
 * `fireMissileWithIdentifier:andTarget:` (`ShipEntity.m:10563-10691`, pin
 * 7437f22), which the player and the NPCs share.
 *
 * Whoever fires pushes a request (`requestMissileLaunch`) with ids and a type
 * only. The world step serves the queue once, after the thinks and the station
 * launches (`releaseMissiles`), so a new missile neither moves nor thinks in
 * the step that launches it, as in Oolite, whose frame copies its entity list
 * before a launch adds to it (`Universe.m:6432-6440`).
 *
 * - The missile takes the launcher's orientation, a flight speed of 150 m/s
 *   and a drift of the launcher's nose times its flight speed plus 250
 *   (`:10632`, `:10667-10668`). The launcher's own drift is no part of it. The
 *   drift is braked like a ship's (`stepShipDrift`).
 * - Its owner is the launcher and it joins no group (`:10640-10661`).
 * - Its AI is the missile's tree, first due on the next tick.
 *
 * The launcher's load is not touched and not asked here: a request is a
 * missile that has already left its owner's list.
 *
 * Total: a request that cannot be served spawns nothing and changes nothing;
 * no function here throws.
 */

import { createMissileAi } from "../ai/priority.js";
import type { SimEvent } from "../events.js";
import type { FlightState } from "../flight/state.js";
import { add, rotate, scale, vec } from "../math.js";
import type { Quat, Vec3 } from "../math.js";
import { playerCollisionRadius, statsFor } from "../npc/stats.js";
import type { NpcStepFacts } from "../npc/stats.js";
import { MAX_ENTITIES, PLAYER_ID } from "./ids.js";
import type { EntityId } from "./ids.js";
import { isMissileKey } from "./limits.js";
import type { MissileKey } from "./limits.js";
import { spawnEntity } from "./world.js";
import type { World } from "./world.js";

/** The flight speed of a new missile, m/s (`setSpeed:150.0f`, `ShipEntity.m:10668`). */
export const MISSILE_SPAWN_SPEED = 150;

/** What the launch adds to the launcher's flight speed, m/s (`throw_speed`, `ShipEntity.m:10578`). */
export const MISSILE_THROW_SPEED = 250;

/** Wegolite's local forward axis (-Z); Oolite's `v_forward` is its +Z. */
const LOCAL_FORWARD = vec(0, 0, -1);

/** One requested launch: who fires, at what, and which missile. */
export interface MissileLaunchRequest {
  readonly launcherId: EntityId;
  readonly targetId: EntityId;
  readonly missileKey: MissileKey;
}

/**
 * Queue a launch for the next drain, as a copy. A malformed id or an unknown
 * missile type is ignored, and so is a request past `MAX_ENTITIES`, more than
 * a world could ever serve in one step.
 */
export function requestMissileLaunch(
  world: World,
  request: MissileLaunchRequest,
): void {
  const { launcherId, targetId, missileKey } = request;
  if (
    !Number.isSafeInteger(launcherId) ||
    !Number.isSafeInteger(targetId) ||
    !isMissileKey(missileKey) ||
    world.missileLaunches.length >= MAX_ENTITIES
  ) {
    return;
  }
  world.missileLaunches.push({ launcherId, targetId, missileKey });
}

/** What a launch reads of the ship that fires: the player or an entity. */
interface Launcher {
  readonly position: Vec3;
  readonly orientation: Quat;
  readonly speed: number;
  readonly radius: number;
}

/** The launcher `id`: the player, or a live entity of the store. */
function launcherOf(
  world: World,
  player: FlightState,
  id: EntityId,
): Launcher | undefined {
  if (id !== PLAYER_ID) return world.store.get(id);
  return {
    position: player.position,
    orientation: player.orientation,
    speed: player.speed,
    radius: playerCollisionRadius(player.mode),
  };
}

/** The position of the target `id`: the player's, or a live entity's. */
function targetPositionOf(
  world: World,
  player: FlightState,
  id: EntityId,
): Vec3 | undefined {
  return id === PLAYER_ID ? player.position : world.store.get(id)?.position;
}

/** The world point a missile starts at: 4 m below and 1 m ahead of the hull. */
function launchPointOf(launcher: Launcher): Vec3 {
  const local = vec(0, -4, -(launcher.radius + 1));
  return add(launcher.position, rotate(launcher.orientation, local));
}

/**
 * Serve and empty the launch queue: one missile per request that can be
 * served, in the order of the requests. A launcher or a target that is gone, a
 * missile type without a warhead row and a full store refuse the launch.
 */
export function releaseMissiles(
  world: World,
  player: FlightState,
  npc: NpcStepFacts | undefined,
  tick: number,
  events: SimEvent[],
): void {
  if (world.missileLaunches.length === 0) return;
  const requests = world.missileLaunches.slice();
  world.missileLaunches.length = 0;
  for (const request of requests) {
    releaseMissile(world, player, npc, tick, events, request);
  }
}

function releaseMissile(
  world: World,
  player: FlightState,
  npc: NpcStepFacts | undefined,
  tick: number,
  events: SimEvent[],
  { launcherId, targetId, missileKey }: MissileLaunchRequest,
): void {
  const facts = npc?.warheads?.get(missileKey);
  const launcher = launcherOf(world, player, launcherId);
  const aim = targetPositionOf(world, player, targetId);
  if (facts === undefined || launcher === undefined || aim === undefined) {
    return;
  }
  const nose = rotate(launcher.orientation, LOCAL_FORWARD);
  const spawned = spawnEntity(
    world,
    {
      kind: "missile",
      specKey: facts.specKey,
      // Our word, not Oolite's: there a launched missile's primary role is its
      // equipment key (`newShipWithRole:` sets it, `Universe.m:3636`,
      // `ShipEntity.m:10599-10611`), which `ROLE_PATTERN`, lower case only,
      // refuses. Both entries carry `missile` as the first word of their role
      // list (`shipdata.plist:2083`, `:2708`). So the role never tells the two
      // types apart, the spec key does (`warheadFor`), and nothing may look for
      // an equipment key in it.
      role: "missile",
      scanClass: "CLASS_MISSILE",
      position: launchPointOf(launcher),
      orientation: launcher.orientation,
      radius: facts.radius,
      maxEnergy: facts.maxEnergy,
      energyRechargeRate: facts.energyRechargeRate,
      speed: MISSILE_SPAWN_SPEED,
      velocity: scale(nose, launcher.speed + MISSILE_THROW_SPEED),
      ownerId: launcherId,
      ai: createMissileAi(tick + 1),
    },
    tick,
  );
  if (!spawned.ok) return;
  const { id, nav } = spawned.entity;
  // `addTarget:` (`ShipEntity.m:10664`). It restarts the tracking curve, which
  // a new entity already leaves pending (`steer.trackingCount` 0), so the step
  // starts it in this tick.
  nav.targetId = targetId;
  nav.destination = vec(aim.x, aim.y, aim.z);
  nav.desiredSpeed = statsFor(npc?.flight, facts.specKey).maxFlightSpeed;
  events.push({
    kind: "missileLaunched",
    missile: id,
    shooter: launcherId,
    target: targetId,
  });
}
