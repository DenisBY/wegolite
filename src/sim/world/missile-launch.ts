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
 * - It starts at the ship's launch position, pushed clear of its hull
 *   (`missileLaunchPose`).
 * - Its owner is the launcher and it joins no group (`:10640-10661`).
 * - Its AI is the missile's tree, first due on the next tick. Whether it must
 *   first turn away from its launcher is decided here, from the pose it is
 *   launched with (`AFT_ARC_COSINE`).
 * - Both ships hear of it in the same step (`:10678-10680`): the launcher
 *   `shipFiredMissile`, the target `shipAttackedWithMissile`, with the launcher
 *   as its primary aggressor. The player has no AI to tell.
 *
 * Requests are served by ascending launcher id, then in the order in which one
 * launcher made them, so the ids of the new missiles do not depend on the
 * order of the thinks.
 *
 * What refuses a launch here (`:10580-10596`, in Oolite's order): no target or
 * one without a presence in space (`:10580`) and a target beyond the scanner
 * range (`:10589`); then a missile type without a warhead row (Oolite's
 * unknown role, `:10613-10614`) and a full store. The caller owns the rest:
 * the time between two launches (`missile_launch_time`, `:10573`), an empty
 * load (`missiles <= 0`, `:10580`), a target that jams the scanner (`:10592`)
 * and the missile's removal from the load (`:10618`), in Phases 36 and 38.
 * Cloaks (`:10585`) do not exist here. So the launcher's load is neither asked
 * nor changed, and the caller learns the outcome from the store.
 *
 * Total: a refused request spawns nothing and changes nothing, without a word;
 * no function here throws.
 */

import { createMissileAi } from "../ai/priority.js";
import { setLaunchAdjust, setPrimaryAggressor } from "../ai/priority/state.js";
import { wegoliteShipBox } from "../dock/corridor.js";
import type { SimEvent } from "../events.js";
import type { FlightState } from "../flight/state.js";
import { SCANNER_MAX_RANGE } from "../flight/torus.js";
import {
  add,
  dot,
  lengthSquared,
  normalizeVec,
  rotate,
  scale,
  sub,
  vec,
} from "../math.js";
import type { Quat, Vec3 } from "../math.js";
import { playerCollisionRadius, statsFor } from "../npc/stats.js";
import type { NpcStepFacts } from "../npc/stats.js";
import { hullOf } from "./debris.js";
import { DOPPELGANGER_SPEC_KEY } from "./doppelganger.js";
import { clearOfBox } from "./eject.js";
import { MAIN_STATION_ID, MAX_ENTITIES, PLAYER_ID } from "./ids.js";
import type { EntityId } from "./ids.js";
import { isMissileKey } from "./limits.js";
import type { MissileKey } from "./limits.js";
import type { BodyView, WorldView } from "./view.js";
import { postAiEvent, spawnEntity } from "./world.js";
import type { World } from "./world.js";

/** The flight speed of a new missile, m/s (`setSpeed:150.0f`, `ShipEntity.m:10668`). */
export const MISSILE_SPAWN_SPEED = 150;

/** What the launch adds to the launcher's flight speed, m/s (`throw_speed`, `ShipEntity.m:10578`). */
export const MISSILE_THROW_SPEED = 250;

/** Wegolite's local forward axis (-Z); Oolite's `v_forward` is its +Z. */
const LOCAL_FORWARD = vec(0, 0, -1);

/**
 * The cosine between a new missile's nose and the way to its target below which
 * the target lies in its aft arc (`oolite-missileAI.js:42`). The missile then
 * flies an evasion first, away from its launcher.
 */
const AFT_ARC_COSINE = -0.8;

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

/** Where a launch starts from: what it reads of the player or an entity. */
export interface MissileLauncher {
  readonly specKey: string;
  readonly position: Vec3;
  readonly orientation: Quat;
  readonly radius: number;
}

/**
 * The launcher `id`: a live entity of the store, or the player, but not one
 * that is docked, dead or in its escape pod.
 */
function launcherOf(
  world: World,
  player: FlightState,
  id: EntityId,
): (MissileLauncher & { readonly speed: number }) | undefined {
  if (id !== PLAYER_ID) return world.store.get(id);
  const { mode } = player;
  if (mode === "docked" || mode === "dead" || mode === "escapePod") {
    return undefined;
  }
  return {
    specKey: DOPPELGANGER_SPEC_KEY,
    position: player.position,
    orientation: player.orientation,
    speed: player.speed,
    radius: playerCollisionRadius(mode),
  };
}

/**
 * The target `id` of a launch by `launcherId`: a body in space other than the
 * launcher. The planet, the sun and a wreck are `CLASS_NO_DRAW`
 * (`ShipEntity.m:10580`); a docked or dead player is no valid target
 * (`isValidTarget`, `:8638-8656`).
 */
function targetOf(
  view: WorldView,
  player: FlightState,
  launcherId: EntityId,
  id: EntityId,
): BodyView | undefined {
  if (id === launcherId) return undefined;
  if (
    id === PLAYER_ID &&
    (player.mode === "docked" || player.mode === "dead")
  ) {
    return undefined;
  }
  const body = view.body(id);
  return body?.scanClass === "CLASS_NO_DRAW" ? undefined : body;
}

/**
 * Whether `target` is in scanner range of `launcher`, the edge included:
 * Oolite refuses with a strict greater-than (`ShipEntity.m:10589`). False for a
 * distance that is not a number.
 */
function inScannerRange(launcher: Vec3, target: Vec3): boolean {
  const range = SCANNER_MAX_RANGE;
  return lengthSquared(sub(target, launcher)) <= range * range;
}

/** `launcher`'s bounding box in Wegolite's axes; without a hull row its collision sphere's. */
function boxOf(
  { specKey, radius: r }: MissileLauncher,
  npc: NpcStepFacts | undefined,
): { readonly min: Vec3; readonly max: Vec3 } {
  const hull =
    npc?.debris === undefined ? undefined : hullOf(npc.debris, specKey);
  return hull === undefined
    ? { min: vec(-r, -r, -r), max: vec(r, r, r) }
    : wegoliteShipBox(hull.boundingBox);
}

/**
 * Where a missile of `missileRadius` leaves `launcher` (`missileLaunchPosition`,
 * `ShipEntity.m:10534-10556`): the kind's `missile_launch_position`, else 4 m
 * below and 1 m ahead of the bounding box. A position on the ship's axis that
 * is not ahead of its middle is illegal and takes that default too. The point
 * is pushed out of the box grown by the missile's radius (`:10626-10630`,
 * `clearOfBox`) and turned by the launcher's orientation, which the missile
 * takes over (`:10634-10635`, `:10665`).
 *
 * The Cobra's own position lies below its middle and behind it, so the push
 * carries the missile down and back, and it passes under the hull.
 */
export function missileLaunchPose(
  launcher: MissileLauncher,
  missileRadius: number,
  npc: NpcStepFacts | undefined,
): { readonly position: Vec3; readonly orientation: Quat } {
  const box = boxOf(launcher, npc);
  const own = statsFor(npc?.flight, launcher.specKey).missileLaunchPosition;
  // Oolite's `z <= 0`; its nose is +Z and ours -Z.
  const legal =
    own !== undefined && !(own.x === 0 && own.y === 0 && own.z >= 0);
  const local = clearOfBox({
    position: legal ? own : vec(0, box.min.y - 4, box.min.z - 1),
    box,
    radius: missileRadius,
  });
  return {
    position: add(launcher.position, rotate(launcher.orientation, local)),
    orientation: launcher.orientation,
  };
}

/**
 * Serve and empty the launch queue: one missile per request that nothing
 * refuses, by ascending launcher id and then in the order of the requests. The
 * module doc lists the refusals. `getView` is the step's view, which also knows
 * the main station and the buoys as targets.
 */
export function releaseMissiles(
  world: World,
  player: FlightState,
  npc: NpcStepFacts | undefined,
  tick: number,
  events: SimEvent[],
  getView: () => WorldView,
): void {
  if (world.missileLaunches.length === 0) return;
  // The sort is stable, so one launcher's requests keep their order.
  const requests = world.missileLaunches
    .slice()
    .sort((a, b) => a.launcherId - b.launcherId);
  world.missileLaunches.length = 0;
  for (const request of requests) {
    releaseMissile(world, player, npc, tick, events, getView(), request);
  }
}

function releaseMissile(
  world: World,
  player: FlightState,
  npc: NpcStepFacts | undefined,
  tick: number,
  events: SimEvent[],
  view: WorldView,
  { launcherId, targetId, missileKey }: MissileLaunchRequest,
): void {
  const launcher = launcherOf(world, player, launcherId);
  if (launcher === undefined) return;
  const target = targetOf(view, player, launcherId, targetId);
  if (target === undefined) return;
  const aim = target.position;
  if (!inScannerRange(launcher.position, aim)) return;
  const facts = npc?.warheads?.get(missileKey);
  if (facts === undefined) return;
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
      ...missileLaunchPose(launcher, facts.radius, npc),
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
  // A full store, or a launcher whose pose is not finite.
  if (!spawned.ok) return;
  const { id, nav, ai, position } = spawned.entity;
  // Oolite decides this in the script's `aiStarted` (`oolite-missileAI.js:42-45`),
  // in the missile's first update and before that update moves it
  // (`ShipEntity.m:2340-2360`). Ours first thinks after its first move, so the
  // launch decides. A target at the missile's own place has no direction, and so
  // no aft arc.
  if (
    ai !== null &&
    dot(normalizeVec(sub(aim, position)), nose) < AFT_ARC_COSINE
  ) {
    setLaunchAdjust(ai, true);
  }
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
  tellBothShips(world, id, launcherId, targetId);
}

/**
 * The events of a launch, in Oolite's order (`ShipEntity.m:10678-10680`), for
 * the drain that `stepWorld` runs after the launches. Only a ship with an AI
 * and the main station can hear one; the station has no handler for it today
 * (`deliverStationEvent`).
 */
function tellBothShips(
  world: World,
  missile: EntityId,
  launcherId: EntityId,
  targetId: EntityId,
): void {
  const launcherAi = world.store.get(launcherId)?.ai ?? null;
  if (launcherAi !== null) {
    postAiEvent(world, {
      to: launcherId,
      name: "shipFiredMissile",
      a: missile,
      b: targetId,
    });
  }
  const targetAi = world.store.get(targetId)?.ai ?? null;
  if (targetAi !== null) setPrimaryAggressor(targetAi, launcherId);
  if (targetAi !== null || targetId === MAIN_STATION_ID) {
    postAiEvent(world, {
      to: targetId,
      name: "shipAttackedWithMissile",
      a: missile,
      b: launcherId,
    });
  }
}
