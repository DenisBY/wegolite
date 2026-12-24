// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * `createWorldView`: the read-only `WorldView` over a world, a layout and the
 * live player (FOUND-13, D-06, D-07).
 *
 * The world never holds the player: the `FlightState` comes in per call, so a
 * Load or an arrival cannot leave a view reading a replaced object (G-8). The
 * five static entities (ids 1-5) resolve through the world's stored records and
 * `layout[record.layoutKey]` at call time, so the layout stays the single
 * authority for their geometry (D-07). Every vector and quaternion that leaves
 * this module is made by `copyVec` and `copyQuat`, so no path hands out a live
 * reference (FOUND-13, Pitfall 19).
 *
 * A buoy (Phase 18, PD-06) is reported at its live position, `buoyPosition`:
 * the layout position plus the world's `buoys.<key>.offset` (PD-02), the
 * layout position itself while that offset is zero, so a world whose buoys
 * never moved reads the same numbers as before. A destroyed buoy
 * (`isBuoyDestroyed`) is not located at all: Oolite removes the entity, so it
 * is neither a valid id, nor a body, nor a scan hit, and an AI or proximity
 * alert that names it lapses.
 *
 * Per-world id scope (CONTEXT D-06 as amended 2026-11-12): the view answers for
 * the ids of its own world only.
 */

import {
  cargoDemand,
  commsPersonality,
  commsRole,
  defenseTargets,
  heldWormhole,
  isStarted,
  launchEndTick,
  maxEscorts as packedMaxEscorts,
  playerRole,
} from "../ai/priority/state.js";
import { TICKS_PER_SECOND } from "../ai/time.js";
import type { AiComponent } from "../ai/types.js";
import { isBehaviourHostile } from "../combat/alert.js";
import { NO_LASER } from "../combat/mounts.js";
import type { Facing, LaserMounts, MountKey } from "../combat/mounts.js";
import type { FlightState } from "../flight/state.js";
import { SCANNER_MAX_RANGE } from "../flight/torus.js";
import type { PlayerLaw } from "../law/legal-status.js";
import { axisAngle, length, mul } from "../math.js";
import type { Quat, Vec3 } from "../math.js";
import { ACCURACY_UNRESOLVED } from "../npc/state.js";
import { createRngState } from "../rng.js";
import {
  npcHasScoop,
  playerCollisionRadius,
  shipKindFor,
  statsFor,
} from "../npc/stats.js";
import { mountRange, npcWeaponType, weaponTypeOn } from "../npc/weapons.js";
import type {
  AiShipKind,
  NpcStepFacts,
  PlayerHoldFacts,
} from "../npc/stats.js";
import { isEscapeCapsule } from "./capsule.js";
import type { Entity } from "./entity.js";
import { ecmProofAnswer } from "./ecm-proof.js";
import { escortIdsOf, groupMemberIdsOf } from "./escort-order.js";
import { playerVelocity, shipVelocity } from "./drift.js";
import {
  MAIN_STATION_ID,
  NO_ENTITY,
  PLANET_ID,
  PLAYER_ID,
  STATION_NAV_BUOY_ID,
  SUN_ID,
  WITCHPOINT_BUOY_ID,
} from "./ids.js";
import type { AiEquipmentKey, EntityId, SharedParamKey } from "./ids.js";
import type { SystemLayout } from "./layout.js";
import { MAX_ENTITY_CARGO } from "./limits.js";
import { routeFromSystem } from "./neighbourhood.js";
import { currentHold, npcHoldCount } from "./npc-hold.js";
import { locationByCode, randomSpatial } from "./placement.js";
import type { LocationCode } from "./placement.js";
import { npcHasEscapePod } from "./pod-fit.js";
import { compareZOrder, OOLITE_Z } from "./sorted-lists.js";
import { buoyPosition, isBuoyDestroyed } from "./statics.js";
import type {
  BodyView,
  CargoSpaceView,
  HoldCommodityView,
  MarketCommodityView,
  ScanFilter,
  ShipStatus,
  ShipSystemsView,
  SharedParamValues,
  ShipView,
  StandingView,
  StationAllegiance,
  SystemInfoView,
  WarheadView,
  WorldView,
  WormholeView,
} from "./view.js";
import {
  BUOY_THREAT_HULL,
  STATION_THREAT_HULL,
  shipThreatAssessment,
  staticAccuracy,
} from "./threat.js";
import type { StaticThreatHull } from "./threat.js";
import type { ThreatHull } from "./threat.js";
import { warheadFor } from "./warheads.js";
import { STATION_GROUP_ID, staticEntity } from "./world.js";
import type { World } from "./world.js";

/**
 * The AI comms clock's reading at a production view's tick 0, in ticks: 60 s,
 * the longest comms window (priority 4 and higher, `oolite-priorityai.js:362`).
 * A controller's `lastCommSent` and `lastCommHeard` start at 0
 * (`oolite-priorityai.js:58-59`), so with this start the constructor's 0 is
 * never inside a window at a world's tick 0 and a fresh AI speaks at once, as
 * in Oolite, whose `clock.adjustedSeconds` is far past every window in play.
 * Every view `createWorldView` returns carries it as `commsClockStart`; it is
 * exported for the tests that seed a stored comms time.
 */
export const COMMS_CLOCK_START_TICKS = 60 * TICKS_PER_SECOND;

function copyVec(v: Vec3): Vec3 {
  return { x: v.x, y: v.y, z: v.z };
}

function copyQuat(q: Quat): Quat {
  return { w: q.w, x: q.x, y: q.y, z: q.z };
}

function copyBody(body: BodyView): BodyView {
  return {
    id: body.id,
    kind: body.kind,
    scanClass: body.scanClass,
    position: copyVec(body.position),
    orientation: copyQuat(body.orientation),
    speed: body.speed,
    totalSpeed: body.totalSpeed,
    velocity: copyVec(body.velocity),
    radius: body.radius,
    ...(body.commodity === undefined ? {} : { commodity: body.commodity }),
    ...(body.escapeCapsule === true ? { escapeCapsule: true } : {}),
    ...(body.hulk === true ? { hulk: true } : {}),
  };
}

/**
 * `BodyView.velocity` and `totalSpeed` of a body that flies, from the one
 * vector, so that the two cannot disagree.
 */
function motionFacts(
  velocity: Vec3,
): Pick<BodyView, "velocity" | "totalSpeed"> {
  return { velocity, totalSpeed: length(velocity) };
}

/**
 * `BodyView.commodity` of `entity`: only a cargo body with contents has one,
 * a pod or plate, or a live escape capsule (plan 32-08), whose one unit of
 * slaves Oolite's salvage test reads as `CLASS_CARGO` with a commodity
 * (`oolite-priorityai.js:2331-2336`).
 */
function commodityFact(entity: Entity): Pick<BodyView, "commodity"> {
  const { kind, podCommodity, podAmount } = entity;
  const cargo = kind === "cargo" || isEscapeCapsule(entity);
  return cargo && podCommodity !== "" && podAmount > 0
    ? { commodity: podCommodity }
    : {};
}

/** `BodyView.escapeCapsule` of `entity`: only a live escape capsule has it. */
function capsuleFact(entity: Entity): Pick<BodyView, "escapeCapsule"> {
  return isEscapeCapsule(entity) ? { escapeCapsule: true } : {};
}

/** `BodyView.hulk` of `entity`: only an abandoned hulk has it (plan 32-10). */
function hulkFact(entity: Entity): Pick<BodyView, "hulk"> {
  return entity.hulk ? { hulk: true } : {};
}

function distanceSquared(a: Vec3, b: Vec3): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return dx * dx + dy * dy + dz * dz;
}

/** A scan hit before ordering. */
interface ScanHit {
  readonly id: EntityId;
  readonly distanceSq: number;
}

/**
 * Oolite's `MAX_SCAN_NUMBER` (`ShipEntity.h:99`): the most ships one
 * `checkScanner` reports. A behavioural constant of the port (fidelity), not a
 * safety bound, so it lives here and not in `./limits.ts`.
 */
export const MAX_SCAN_NUMBER = 32;

/** The scanner's reach squared: Oolite's `scannerRange2` for `SCANNER_MAX_RANGE`. */
const SCANNER_RANGE2 = SCANNER_MAX_RANGE * SCANNER_MAX_RANGE;

/** The scan classes `checkScannerIgnoringUnpowered` skips (`ShipEntity.m:8493-8522`). */
function isUnpowered(body: BodyView): boolean {
  return body.scanClass === "CLASS_CARGO" || body.scanClass === "CLASS_ROCK";
}

/**
 * The priority AI's aegis rule for a neutral station
 * (`oolite-priorityai.js:1370-1373`): within this many metres of the main
 * station it counts as `galcop`.
 */
const AEGIS_NEUTRAL_RANGE = 51_200;

/**
 * Oolite's `weapon_facings` default, `VALID_WEAPON_FACINGS` (`OOTypes.h:196-206`,
 * `ShipEntity.m:298`): every facing, for a ship whose kind has no facts row.
 */
const DEFAULT_WEAPON_FACINGS = 15;

/** No weapon on any facing: a ship whose kind has no facts row. */
const NO_WEAPONS: LaserMounts = Object.freeze({
  fore: NO_LASER,
  aft: NO_LASER,
  port: NO_LASER,
  starboard: NO_LASER,
});

/**
 * The player's `weapon_facings`: cobra3-player authors none, so it is
 * `VALID_WEAPON_FACINGS` 15 (`ShipEntity.m:298`), every facing.
 */
const PLAYER_WEAPON_FACINGS = 15;

/** The role `hasRole:@"thargoid-mothership"` tests (`OOJSShip.m:3887`). */
const THARGOID_MOTHERSHIP_ROLE = "thargoid-mothership";

/** Oolite's `ALERT_CONDITION_*` (`ShipEntity.h:169-172`); 0 is docked. */
const ALERT_NONE = 0;
const ALERT_GREEN = 1;
const ALERT_YELLOW = 2;
const ALERT_RED = 3;

/**
 * The missile term of `damageAssessment` while NPC missiles are cut (owner
 * decision D-29, 2026-12-04; FIDELITY E-341). Oolite adds 1 when the hull has
 * a missile capacity and no missile left (`OOJSShip.m:3779-3782`); every NPC
 * spawns with none here (FIDELITY E-194, todo `2026-11-25-missiles-and-ecm.md`),
 * so the term counts as satisfied and adds 0. The missiles tripwire's case (f)
 * (`tests/guards/npc-missiles-tripwire.test.ts`) fails while this constant
 * stands and an entity or spawn member holds a missile count: port the term
 * from the load then.
 */
const D29_MISSILE_TERM = 0;

/**
 * Oolite's low-fuel line for a ship with injectors, in tenths of a light year:
 * `[thisEnt fuel] < 35` (`OOJSShip.m:3785`), half the 7 LY tank.
 */
const INJECTOR_LOW_FUEL = 35;

/**
 * The player's `cargoSpaceCapacity`, `cargoSpaceUsed` and
 * `cargoSpaceAvailable` (`OOJSShip.m:836-846`) from the step's hold facts
 * (plan 23.1-07): the space available stops at 0 (`ShipEntity.m:7208-7214`)
 * and the use is the capacity less it. An empty hold of capacity 0 without
 * the facts.
 */
function playerHoldOf(hold: PlayerHoldFacts | undefined): CargoSpaceView {
  if (hold === undefined) return { capacity: 0, used: 0, available: 0 };
  const capacity = Math.max(0, hold.capacity);
  const available = Math.max(0, capacity - hold.held);
  return { capacity, used: capacity - available, available };
}

/** `player.roleWeights` (D8): eight entries, every one `player-unknown`. */
const PLAYER_ROLE_WEIGHT_COUNT = 8;
const PLAYER_UNKNOWN_ROLE = "player-unknown";

/**
 * How `sharedParam` reads each shared key of a started priority AI, through
 * the accessors of the state module that owns the keys, as fresh copies. `cd`
 * is the four `oolite_intership` fields other ships read; the ship's private
 * dropped-cargo record stays out.
 */
const SHARED_READERS: {
  readonly [K in SharedParamKey]: (ai: AiComponent) => SharedParamValues[K];
} = Object.freeze({
  cd: (ai: AiComponent) => ({
    cargodemand: cargoDemand(ai, "cargodemand"),
    cargodemanded: cargoDemand(ai, "cargodemanded"),
    cargodemandmet: cargoDemand(ai, "cargodemandmet"),
    cargodemandpaid: cargoDemand(ai, "cargodemandpaid"),
  }),
  prole: (ai: AiComponent) => playerRole(ai),
  crp: (ai: AiComponent) => ({
    role: commsRole(ai),
    personality: commsPersonality(ai),
  }),
});

/**
 * `WorldView.sharedParam`'s rule over one AI component (D-23): `undefined`
 * unless the component is a started priority AI (Oolite's `oolite_intership`
 * exists only after the constructor, `oolite-priorityai.js:52`) and `key` is a
 * shared key; else a fresh copy. The view applies it to a live ship's
 * component, the replay harness to the components it holds.
 */
export function readSharedParam<K extends SharedParamKey>(
  ai: AiComponent | null | undefined,
  key: K,
): SharedParamValues[K] | undefined {
  if (ai === undefined || ai === null || !isStarted(ai)) return undefined;
  if (!Object.hasOwn(SHARED_READERS, key)) return undefined;
  return SHARED_READERS[key](ai);
}

/**
 * The main station's shared AI state as its group reads it (plan 25-12): the
 * station's script has decided the player's role by the time a ship of its
 * group asks (`oolite-priorityai.js:1179-1188`, its own `playerRoleAssessment`
 * at the start), and the role weights hold only `player-unknown`, so `prole`
 * answers that role. Its comms role is `station`, which no ship of its group
 * shares, and its cargo demand is never read: both stay undefined.
 */
function stationSharedParam<K extends SharedParamKey>(
  key: K,
): SharedParamValues[K] | undefined {
  const shared: { readonly [P in SharedParamKey]?: SharedParamValues[P] } = {
    prole: PLAYER_UNKNOWN_ROLE,
  };
  return Object.hasOwn(shared, key) ? shared[key] : undefined;
}

function isFiniteCourse(destination: Vec3, desiredRange: number): boolean {
  return (
    Number.isFinite(destination.x) &&
    Number.isFinite(destination.y) &&
    Number.isFinite(destination.z) &&
    Number.isFinite(desiredRange)
  );
}

/**
 * The unit vector from `from` towards `to`. When they coincide, Oolite's
 * `make_HPvector(0, 0, 1)` (`Universe.m:5341-5344`, `:5403-5406`), which is
 * `(0, 0, -1)` in Wegolite's axes (Oolite's z is Wegolite's `-z`,
 * `./layout.ts`). Past that component test the C calls `HPvector_normal`, which
 * answers the zero vector when the squared length is 0
 * (`OOHPVector.h:265-271`, `:288-291`): a non-zero difference whose square
 * underflows has no direction, so no body lies ahead of it.
 */
function courseDirection(from: Vec3, to: Vec3): Vec3 {
  return unitOr(
    { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z },
    { x: 0, y: 0, z: -1 },
  );
}

/**
 * The C's `if (v.x || v.y || v.z) v = HPvector_normal(v); else <fallback>`
 * (`Universe.m:5341-5344`, `:5403-5406`, `:5455-5458`, `:5465-5468`): `fallback`
 * when every component is exactly 0, else the unit vector, or the zero vector
 * when the squared length is 0 (`HPvector_normal`, `OOHPVector.h:265-271`,
 * `:288-291`; doubles on both sides, so the same components underflow).
 */
function unitOr(v: Vec3, fallback: Vec3): Vec3 {
  if (v.x === 0 && v.y === 0 && v.z === 0) return fallback;
  const length2 = v.x * v.x + v.y * v.y + v.z * v.z;
  if (length2 === 0) return { x: 0, y: 0, z: 0 };
  const length = Math.sqrt(length2);
  return { x: v.x / length, y: v.y / length, z: v.z / length };
}

/**
 * `hazardOnRouteFromEntity:toDistance:fromPoint:` (`Universe.m:5317-5377`)
 * over `bodies` in their given order: the first body whose centre projects
 * ahead of the ship and short of the destination less `dist`, within 1.1 x
 * the two radii of the course. `NO_ENTITY` when none, or when the ship is
 * already within `dist` of the destination.
 */
function hazardOnRoute(
  ship: BodyView,
  destination: Vec3,
  dist: number,
  bodies: readonly BodyView[],
): EntityId {
  const p1 = ship.position;
  const nearest = Math.sqrt(distanceSquared(destination, p1)) - dist;
  if (nearest < 0) return NO_ENTITY;
  const f1 = courseDirection(p1, destination);
  for (const body of bodies) {
    const ex = body.position.x - p1.x;
    const ey = body.position.y - p1.y;
    const ez = body.position.z - p1.z;
    const forward = ex * f1.x + ey * f1.y + ez * f1.z;
    if (forward > 0 && forward < nearest) {
      const cr = 1.1 * (body.radius + ship.radius);
      const closest = {
        x: p1.x + forward * f1.x,
        y: p1.y + forward * f1.y,
        z: p1.z + forward * f1.z,
      };
      if (distanceSquared(closest, body.position) < cr * cr) return body.id;
    }
  }
  return NO_ENTITY;
}

/**
 * `getSafeVectorFromEntity:toDistance:fromPoint:` (`Universe.m:5379-5491`,
 * "heuristic three") over `bodies` in their given order: the destination
 * itself, or, for the nearest body ahead within 1.2 x the two radii of the
 * course, a waypoint pushed from its centre three parts back towards the ship
 * and one part out from the course, by the ship's distance to that centre
 * clamped to 1.25 to 5 x those radii. A fresh vector.
 *
 * The C jitters the centre by `Ranrot()` when the course runs exactly through
 * it (`dist2 == 0.0`); a view draws from no stream, so that measure-zero case
 * keeps the unjittered centre (the outward fallback `(0, 1, 0)` still applies).
 */
function safeVectorFrom(
  ship: BodyView,
  destination: Vec3,
  dist: number,
  bodies: readonly BodyView[],
): Vec3 {
  const p1 = ship.position;
  let result: Vec3 = copyVec(destination);
  let nearest = Math.sqrt(distanceSquared(destination, p1)) - dist;
  const f1 = courseDirection(p1, destination);
  for (const body of bodies) {
    const ex = body.position.x - p1.x;
    const ey = body.position.y - p1.y;
    const ez = body.position.z - p1.z;
    const forward = ex * f1.x + ey * f1.y + ez * f1.z;
    if (!(forward > 0 && forward < nearest)) continue;
    const cr = 1.2 * (body.radius + ship.radius);
    const closest = {
      x: p1.x + forward * f1.x,
      y: p1.y + forward * f1.y,
      z: p1.z + forward * f1.z,
    };
    if (!(distanceSquared(closest, body.position) < cr * cr)) continue;
    const centre = copyVec(body.position);
    nearest = forward;
    const outward = unitOr(
      {
        x: closest.x - centre.x,
        y: closest.y - centre.y,
        z: closest.z - centre.z,
      },
      { x: 0, y: 1, z: 0 },
    );
    // The C's fallback `backward.z = -1.0` is `+1` in Wegolite's z.
    const backward = unitOr(
      { x: p1.x - centre.x, y: p1.y - centre.y, z: p1.z - centre.z },
      { x: 0, y: 0, z: 1 },
    );
    const reach = Math.min(
      Math.max(Math.sqrt(distanceSquared(centre, p1)), cr * 1.25),
      cr * 5,
    );
    result = {
      x: centre.x + 0.25 * (outward.x * reach) + 0.75 * (backward.x * reach),
      y: centre.y + 0.25 * (outward.y * reach) + 0.75 * (backward.y * reach),
      z: centre.z + 0.25 * (outward.z * reach) + 0.75 * (backward.z * reach),
    };
  }
  return result;
}

/**
 * `system.locationFromCode` over a layout (`OOJSSystem.m:880-903`, plan
 * 23.1-08): one draw from `random` seeds a mulberry32 stream (the draw is
 * `k / 2^32`, so the seed is `k` exactly), and `locationByCode` samples the
 * code's region on it. With `bodies` false (no sun or no planet, Oolite's
 * `sun == nil || planet == nil`) every code samples the WITCHPOINT region,
 * as `OOJSSystem.m:893-895` does. A capped rejection loop's fallback point
 * is answered as is (`placement.ts`, `MAX_PLACEMENT_TRIES`).
 */
export function locationFromLayout(
  layout: SystemLayout,
  bodies: boolean,
  code: LocationCode,
  random: () => number,
): Vec3 {
  const rng = createRngState(Math.floor(random() * 4_294_967_296));
  return locationByCode(rng, bodies ? code : "WITCHPOINT", layout).position;
}

/**
 * `Vector3D.random()` (`OOJSVector.m:1183-1195`): one draw from `random`
 * seeds a mulberry32 stream exactly as `locationFromLayout` does, and
 * `randomSpatial(rng, 1)` samples the unit ball on it. A capped rejection
 * loop's fallback point is answered as is (`MAX_PLACEMENT_TRIES`).
 */
export function randomSpatialFrom(random: () => number): Vec3 {
  const rng = createRngState(Math.floor(random() * 4_294_967_296));
  return randomSpatial(rng, 1).position;
}

/**
 * A view of `world` as seen by AI code. `player` is read on every call through
 * the object it was created with; create a new view after replacing the
 * `FlightState`. The returned view is read-only and hands out copies.
 *
 * The code under `src/` makes its views with `stepView`, which fixes the radius
 * and cannot be called without saying whose law the view reads; this function
 * is its core and the tests' door.
 *
 * `playerRadius` is the player's hull collision radius in metres, reported as
 * `body(PLAYER_ID).radius`; a caller that omits it gets 0.
 *
 * `law` is the player's live standing (a `PlayerCombatState`), read on each
 * `playerStanding()` and `markedForFines()` call; a caller that omits it gets a
 * clean player.
 *
 * `facts` is the tick's `NpcStepFacts` (Phase 23, plan 23-04): the members that
 * read facts the world cannot hold (the system, the player's ident lock) answer
 * from it, and with it absent answer their documented empty values, so a world
 * stepped without them reads nothing new.
 */
export function createWorldView(
  world: World,
  player: FlightState,
  layout: SystemLayout,
  playerRadius = 0,
  law?: PlayerLaw,
  facts?: NpcStepFacts,
): WorldView {
  /**
   * The body for `id` with live references inside it. Private: every public
   * return path copies the result through `copyBody` or `copyVec`/`copyQuat`.
   */
  function locate(id: EntityId): BodyView | undefined {
    if (id === PLAYER_ID) {
      return {
        id: PLAYER_ID,
        kind: "player",
        scanClass: "CLASS_PLAYER",
        position: player.position,
        orientation: player.orientation,
        speed: player.speed,
        ...motionFacts(playerVelocity(player)),
        radius: playerRadius,
      };
    }
    const record = staticEntity(world, id);
    if (record !== undefined) {
      const key = record.layoutKey;
      const buoyKey =
        key === "witchpoint" || key === "navBuoy" ? key : undefined;
      // A destroyed buoy is gone from the view (Oolite removes the entity).
      if (buoyKey !== undefined && isBuoyDestroyed(world, buoyKey)) {
        return undefined;
      }
      // The station's presentation roll lives in `stationAngle`; compose it
      // exactly as the renderer does (src/render/bodies/station.ts): the base
      // orientation first, then the roll about local +Z.
      const orientation: Quat =
        record.kind === "station"
          ? mul(layout.stationBaseQuat, axisAngle(0, 0, 1, player.stationAngle))
          : { w: 1, x: 0, y: 0, z: 0 };
      const body = layout[key];
      return {
        id: record.id,
        kind: record.kind,
        scanClass: record.scanClass,
        position:
          buoyKey === undefined
            ? body.position
            : buoyPosition(world, layout, buoyKey),
        orientation,
        speed: 0,
        totalSpeed: 0,
        velocity:
          buoyKey === undefined
            ? { x: 0, y: 0, z: 0 }
            : world.buoys[buoyKey].velocity,
        radius: body.radius,
      };
    }
    const entity = world.store.get(id);
    if (entity === undefined) return undefined;
    return {
      id: entity.id,
      kind: entity.kind,
      scanClass: entity.scanClass,
      position: entity.position,
      orientation: entity.orientation,
      speed: entity.speed,
      ...motionFacts(shipVelocity(entity)),
      radius: entity.radius,
      ...commodityFact(entity),
      ...capsuleFact(entity),
      ...hulkFact(entity),
    };
  }

  function shipOf(entity: Entity): ShipView {
    return {
      id: entity.id,
      kind: entity.kind,
      scanClass: entity.scanClass,
      position: copyVec(entity.position),
      orientation: copyQuat(entity.orientation),
      speed: entity.speed,
      ...motionFacts(shipVelocity(entity)),
      radius: entity.radius,
      ...commodityFact(entity),
      ...capsuleFact(entity),
      ...hulkFact(entity),
      behaviour: entity.nav.behaviour,
      targetId: entity.nav.targetId,
      destination: copyVec(entity.nav.destination),
      desiredRange: entity.nav.desiredRange,
      desiredSpeed: entity.nav.desiredSpeed,
      bounty: entity.bounty,
      role: entity.role,
      groupId: entity.groupId,
      energy: entity.energy,
      maxEnergy: entity.maxEnergy,
      cargo: npcHoldCount(entity),
      accuracy: entity.steer.accuracy,
      escortSlot: entity.steer.escortSlot,
      ownerId: entity.ownerId,
      maxSpeed: statsFor(facts?.flight, entity.specKey).maxFlightSpeed,
    };
  }

  /**
   * Oolite's `isShip` bodies the scanner may report, live at call time: every
   * live dynamic entity, the main station, a buoy that is not destroyed and
   * the player unless docked or dead (`isValidTarget`,
   * `ShipEntity.m:8638-8656`, refuses a docked or dead ship; of the located
   * bodies only the player can be either). Planet and sun are no ships (the
   * C's "skip non-ships").
   */
  function scannerBody(id: EntityId): BodyView | undefined {
    if (id === PLANET_ID || id === SUN_ID) return undefined;
    if (
      id === PLAYER_ID &&
      (player.mode === "docked" || player.mode === "dead")
    ) {
      return undefined;
    }
    return locate(id);
  }

  /** The system facts' row for an entity's kind, undefined without facts or row. */
  function shipKindOf(entity: Entity): AiShipKind | undefined {
    return shipKindFor(facts?.system?.shipKinds, entity.specKey);
  }

  /**
   * `Ship.roleIsInCategory(role, category)` (`Universe.m:2808-2815`): the
   * category's compiled roles list `role`; false for an unknown category or
   * without the facts.
   */
  function roleInCategoryOf(role: string, category: string): boolean {
    const categories = facts?.system?.roleCategories;
    if (categories === undefined) return false;
    for (const row of categories) {
      if (row.category === category) return row.roles.includes(role);
    }
    return false;
  }

  /** Oolite's `isFleeing` test of a ship's behaviour (`OOJSShip.m:982-986`). */
  function isFleeingEntity(entity: Entity): boolean {
    const behaviour = entity.nav.behaviour;
    return behaviour === "FLEE_TARGET" || behaviour === "FLEE_EVASIVE_ACTION";
  }

  /**
   * The weapon type an entity holds on each facing: its populator override
   * (`Entity.weaponTypes`) over its kind's compiled type, through the one
   * lookup rule the steering uses (`weaponTypeOn`, `../npc/weapons.ts`,
   * plan 23.1-12): an override outside the mount vocabulary is corrupt and
   * holds nothing.
   */
  function weaponsOf(
    entity: Entity,
    kind: AiShipKind | undefined,
  ): LaserMounts {
    const compiled = kind?.weapons ?? NO_WEAPONS;
    const of = (facing: Facing): MountKey =>
      weaponTypeOn(entity.weaponTypes[facing], compiled[facing]);
    return {
      fore: of("fore"),
      aft: of("aft"),
      port: of("port"),
      starboard: of("starboard"),
    };
  }

  /**
   * An NPC's `weaponRange` ivar (see `WorldView.targetWeaponRange`): the range
   * of the weapon its last fire attempt loaded (`ShipEntity.m:10013-10014`,
   * 10051-10052; `weapon.loadedFacing`, plan 23.1-04), its own type on that
   * facing (`npcWeaponType`, the populator override over the flight row,
   * plan 23.1-12).
   */
  function loadedWeaponRangeOf(entity: Entity): number {
    const stats = statsFor(facts?.flight, entity.specKey);
    return mountRange(npcWeaponType(entity, stats, entity.weapon.loadedFacing));
  }

  /**
   * The `ThreatHull` of a live dynamic entity (see
   * `WorldView.threatAssessment`): its kind's flight row and kind facts, its
   * energy, injectors, accuracy and behaviour. No NPC carries ECM (E-194); an
   * unresolved accuracy reads 0.
   */
  /**
   * The hull of a static body that `ShipThreatAssessment` assesses: the main
   * station, or a buoy the view still shows; undefined for any other id.
   */
  function staticThreatHull(id: EntityId): StaticThreatHull | undefined {
    const kind =
      locate(id) === undefined ? undefined : staticEntity(world, id)?.kind;
    if (kind === "station" && id === MAIN_STATION_ID)
      return STATION_THREAT_HULL;
    if (kind === "buoy") return BUOY_THREAT_HULL;
    return undefined;
  }

  function entityThreatHull(entity: Entity): ThreatHull {
    const kind = shipKindOf(entity);
    const accuracy = entity.steer.accuracy;
    return {
      maxFlightSpeed: statsFor(facts?.flight, entity.specKey).maxFlightSpeed,
      maxEnergy: entity.maxEnergy,
      missileCapacity: kind?.missileCapacity ?? 0,
      turretCount: kind?.turretCount ?? 0,
      weaponFacings: kind?.weaponFacings ?? DEFAULT_WEAPON_FACINGS,
      weapons: weaponsOf(entity, kind),
      hasEcm: false,
      hasFuelInjection: entity.hasInjectors,
      isThargoid: entity.scanClass === "CLASS_THARGOID",
      isMothership: entity.role === THARGOID_MOTHERSHIP_ROLE,
      isFleeing: isFleeingEntity(entity),
      pilot: {
        kind: "npc",
        accuracy: accuracy === ACCURACY_UNRESOLVED ? 0 : accuracy,
      },
    };
  }

  /**
   * The player's `ThreatHull` from `NpcStepFacts.playerThreat` and the score
   * (see `WorldView.threatAssessment`); undefined without the facts. The
   * player is fleeing when its status is at or above CARGO
   * (`OOJSShip.m:3904-3906`), carried as `NpcStepFacts.playerFleeing`
   * (plan 23.1-06).
   */
  function playerThreatHull(): ThreatHull | undefined {
    const threat = facts?.playerThreat;
    if (threat === undefined) return undefined;
    return {
      maxFlightSpeed: threat.maxFlightSpeed,
      maxEnergy: threat.maxEnergy,
      missileCapacity: threat.missileCapacity,
      turretCount: 0,
      weaponFacings: PLAYER_WEAPON_FACINGS,
      weapons: threat.weapons,
      hasEcm: threat.hasEcm,
      hasFuelInjection: threat.hasFuelInjection,
      isThargoid: false,
      isMothership: false,
      isFleeing: facts?.playerFleeing === true,
      pilot: { kind: "player", score: facts?.playerScore ?? 0 },
    };
  }

  /**
   * The bodies the course checks test, other than `self`: the planet, the sun
   * and the main station, in Oolite's `sortedEntities` order (nearest the
   * player first, `Universe.m:5084-5094`), ties by ascending id.
   */
  function courseBodies(self: EntityId): BodyView[] {
    const bodies: BodyView[] = [];
    for (const id of [PLANET_ID, SUN_ID, MAIN_STATION_ID]) {
      if (id === self) continue;
      const body = locate(id);
      if (body !== undefined) bodies.push(body);
    }
    return bodies
      .map((body) => ({
        body,
        key: distanceSquared(body.position, player.position),
      }))
      .sort((a, b) =>
        a.key < b.key ? -1 : a.key > b.key ? 1 : a.body.id - b.body.id,
      )
      .map((entry) => entry.body);
  }

  /**
   * Oolite's `primaryTarget` validity and `isShip` for a target of `self`: a
   * ship-like body (`scannerBody`: not the planet or the sun, not a docked or
   * dead player, not a dead entity or a destroyed buoy) other than `self`
   * (`ShipEntity.m:8718-8733`, `isValidTarget` at `:8638-8656`).
   */
  function isShipTarget(target: EntityId, self: EntityId): boolean {
    return target !== self && scannerBody(target) !== undefined;
  }

  /** `hasHostileTarget` of a live dynamic entity (`ShipEntity.m:6430-6444`). */
  function entityHasHostileTarget(entity: Entity): boolean {
    if (!isShipTarget(entity.nav.targetId, entity.id)) return false;
    if (entity.kind === "missile" || entity.scanClass === "CLASS_MISSILE") {
      return true;
    }
    // `(behaviour == BEHAVIOUR_AVOID_COLLISION) && previousCondition` reads
    // the saved behaviour; without one the C falls through to
    // `IsBehaviourHostile(AVOID_COLLISION)`, which is false.
    const saved = entity.steer.saved;
    if (entity.nav.behaviour === "AVOID_COLLISION" && saved !== null) {
      return isBehaviourHostile(saved.behaviour);
    }
    return isBehaviourHostile(entity.nav.behaviour);
  }

  /** `hasHostileTarget` for any id: an NPC, the player, else false. */
  function hasHostileTargetOf(id: EntityId): boolean {
    if (id === PLAYER_ID) {
      // `PlayerEntity.m:10434-10438`: the player's primary target (its ident
      // lock) must be a ship with a hostile target aimed at the player.
      const target = facts?.playerIdentTarget ?? NO_ENTITY;
      if (!isShipTarget(target, PLAYER_ID)) return false;
      // The main station is a ship to Oolite: its own target and level
      // (plan 25-12).
      if (target === MAIN_STATION_ID) {
        return stationHasHostileTarget() && stationTargetOf() === PLAYER_ID;
      }
      const entity = world.store.get(target);
      return (
        entity !== undefined &&
        entityHasHostileTarget(entity) &&
        entity.nav.targetId === PLAYER_ID
      );
    }
    if (id === MAIN_STATION_ID) return stationHasHostileTarget();
    const entity = world.store.get(id);
    return entity !== undefined && entityHasHostileTarget(entity);
  }

  /**
   * The main station's target (plan 25-12): the record's `target` while it is
   * a valid body other than the station (Oolite's weak `primaryTarget`), else
   * none.
   */
  function stationTargetOf(): EntityId {
    const target = world.station.target;
    return target !== undefined && isShipTarget(target, MAIN_STATION_ID)
      ? target
      : NO_ENTITY;
  }

  /**
   * `[StationEntity hasHostileTarget]` (`StationEntity.m:1110-1113`): a target
   * and a raw alert level of yellow or red (`super`'s test needs a hostile
   * behaviour, which a station never has).
   */
  function stationHasHostileTarget(): boolean {
    return (
      stationTargetOf() !== NO_ENTITY &&
      (world.station.alert === ALERT_YELLOW ||
        world.station.alert === ALERT_RED)
    );
  }

  /** The main station's live defence targets: the record's marks (plan 25-12). */
  function stationDefenseTargets(): readonly EntityId[] {
    return world.station.marks.filter((id) => locate(id) !== undefined);
  }

  /** The live defense targets of an entity's AI (the one liveness rule, `isValid`). */
  function defenseTargetsOf(entity: Entity): readonly EntityId[] {
    return entity.ai === null
      ? []
      : defenseTargets(entity.ai, (id) => locate(id) !== undefined);
  }

  /** `realAlertCondition` of a live dynamic entity (`ShipEntity.m:12879-12932`). */
  function entityAlertCondition(entity: Entity): number {
    if (entityHasHostileTarget(entity)) return ALERT_RED;
    // `[ship hasHostileTarget] || ([ship isPlayer] && [PLAYER weaponsOnline])`
    // within `scannerRange`: the player's weapons are always online here.
    const threatens = (id: EntityId): boolean => {
      if (id !== PLAYER_ID && !hasHostileTargetOf(id)) return false;
      const other = locate(id);
      return (
        other !== undefined &&
        distanceSquared(other.position, entity.position) < SCANNER_RANGE2
      );
    };
    if (defenseTargetsOf(entity).some(threatens)) return ALERT_RED;
    // `:12898-12909` "also need to check primary target separately" sits in
    // the `else` of `hasHostileTarget`, so its own `hasHostileTarget` test is
    // always false there and the block never fires; it is left out as the C
    // leaves it dead.
    if (groupMemberIdsOf(world, entity.groupId).some(threatens)) {
      return ALERT_RED;
    }
    // `_escortGroup` when it is not `_group`: the ship and its escorts. When
    // it is the same group its members were tested above, so testing them
    // again changes no answer.
    if ([entity.id, ...escortIdsOf(world, entity.id)].some(threatens)) {
      return ALERT_RED;
    }
    return ALERT_YELLOW;
  }

  /** The memoised z order of the scanner's bodies, built at the first `scanner` call. */
  let zOrder: readonly EntityId[] | undefined;
  function scannerZOrder(): readonly EntityId[] {
    if (zOrder !== undefined) return zOrder;
    const bodies: BodyView[] = [];
    for (const id of [
      MAIN_STATION_ID,
      WITCHPOINT_BUOY_ID,
      STATION_NAV_BUOY_ID,
      PLAYER_ID,
    ]) {
      const body = scannerBody(id);
      if (body !== undefined) bodies.push(body);
    }
    for (const entity of world.store.live) {
      if (entity.dead) continue;
      const body = locate(entity.id);
      if (body !== undefined) bodies.push(body);
    }
    bodies.sort(compareZOrder);
    zOrder = bodies.map((body) => body.id);
    return zOrder;
  }

  /** Every id a scan may report, ascending within each group. */
  function candidateIds(): EntityId[] {
    const ids: EntityId[] = world.statics.map((record) => record.id);
    ids.push(PLAYER_ID);
    for (const entity of world.store.live) {
      if (!entity.dead) ids.push(entity.id);
    }
    return ids;
  }

  return {
    tick: player.tick,
    commsClockStart: COMMS_CLOCK_START_TICKS,
    playerId: PLAYER_ID,
    isValid(id: EntityId): boolean {
      return locate(id) !== undefined;
    },
    body(id: EntityId): BodyView | undefined {
      const found = locate(id);
      return found === undefined ? undefined : copyBody(found);
    },
    ship(id: EntityId): ShipView | undefined {
      const entity = world.store.get(id);
      return entity === undefined ? undefined : shipOf(entity);
    },
    scan(
      self: EntityId,
      range: number,
      filter?: ScanFilter,
    ): readonly EntityId[] {
      if (!Number.isFinite(range) || range < 0) return [];
      const origin = locate(self);
      if (origin === undefined) return [];
      const rangeSq = range * range;
      const kinds = filter?.kinds;
      const hits: ScanHit[] = [];
      for (const id of candidateIds()) {
        if (id === self) continue;
        const body = locate(id);
        if (body === undefined) continue;
        if (kinds !== undefined && !kinds.includes(body.kind)) continue;
        const distanceSq = distanceSquared(origin.position, body.position);
        if (distanceSq <= rangeSq) hits.push({ id, distanceSq });
      }
      hits.sort((a, b) =>
        a.distanceSq < b.distanceSq
          ? -1
          : a.distanceSq > b.distanceSq
            ? 1
            : a.id - b.id,
      );
      return hits.map((hit) => hit.id);
    },
    mainStation(): EntityId {
      return MAIN_STATION_ID;
    },
    mainPlanet(): EntityId {
      return PLANET_ID;
    },
    sun(): EntityId {
      return SUN_ID;
    },
    playerStanding(): StandingView {
      return {
        legalStatus: law?.standing.legalStatus ?? 0,
        kills: law?.standing.kills ?? 0,
      };
    },
    markedForFines(id: EntityId): boolean {
      if (id === PLAYER_ID) return law?.markedForFines === true;
      return world.store.get(id)?.markedForFines ?? false;
    },
    groupLeader(groupId: EntityId): EntityId {
      // The main station leads its group for its whole life, with or without
      // the record, which is pruned with the group's last ship (plan 25-12).
      if (groupId === STATION_GROUP_ID) return MAIN_STATION_ID;
      // A linear scan: a world holds at most `MAX_WORLD_GROUPS` records.
      for (const group of world.groups) {
        if (group.id !== groupId) continue;
        // `OOShipGroup.leader` is a weak reference (`OOShipGroup.m:146-156`):
        // a dead or retired leader reads as none; and a leader's removal
        // clears it (`:277-278`), so a live leader out of the group does too.
        return world.store.get(group.leader)?.groupId === group.id
          ? group.leader
          : NO_ENTITY;
      }
      return NO_ENTITY;
    },
    groupRecordLeader(groupId: EntityId): EntityId {
      if (groupId === STATION_GROUP_ID) return MAIN_STATION_ID;
      for (const group of world.groups) {
        if (group.id !== groupId) continue;
        // A live leader that left the group was cleared (`OOShipGroup.m:
        // 277-278`); a dead or retired one is kept, as the record holds it.
        const leader = world.store.get(group.leader);
        return leader === undefined || leader.groupId === group.id
          ? group.leader
          : NO_ENTITY;
      }
      return NO_ENTITY;
    },
    scanner(self: EntityId, ignoreUnpowered = false): readonly EntityId[] {
      const order = scannerZOrder();
      const origin = scannerBody(self);
      const at = order.indexOf(self);
      if (origin === undefined || at < 0) return [];
      const selfZ = OOLITE_Z(origin.position);
      const found: EntityId[] = [];
      // One direction of the C's walk: `step` -1 follows `z_previous` (down
      // the list), +1 `z_next`. A dead or retired id is skipped as the C skips
      // a non-ship, and so is an unpowered body when asked, before the window
      // test. The window test ends the direction; the range test only filters.
      const walk = (step: -1 | 1): void => {
        for (
          let i = at + step;
          i >= 0 && i < order.length && found.length < MAX_SCAN_NUMBER;
          i += step
        ) {
          const id = order[i];
          if (id === undefined) break;
          const body = scannerBody(id);
          if (body === undefined) continue;
          if (ignoreUnpowered && isUnpowered(body)) continue;
          const z = OOLITE_Z(body.position);
          const inWindow =
            step < 0
              ? z > selfZ - SCANNER_MAX_RANGE
              : z < selfZ + SCANNER_MAX_RANGE;
          if (!inWindow) break;
          if (
            distanceSquared(origin.position, body.position) < SCANNER_RANGE2
          ) {
            found.push(id);
          }
        }
      };
      walk(-1);
      walk(1);
      return found;
    },
    playerIdentTarget(): EntityId {
      return facts?.playerIdentTarget ?? NO_ENTITY;
    },
    stationTarget(): EntityId {
      return stationTargetOf();
    },
    shipStatus(id: EntityId): ShipStatus {
      const body = locate(id);
      if (body === undefined) return "STATUS_DEAD";
      if (id === MAIN_STATION_ID) return "STATUS_ACTIVE";
      const ai = world.store.get(id)?.ai ?? null;
      return ai !== null && launchEndTick(ai) !== 0
        ? "STATUS_LAUNCHING"
        : "STATUS_IN_FLIGHT";
    },
    systemInfo(): SystemInfoView | undefined {
      const system = facts?.system;
      if (system === undefined) return undefined;
      return {
        systemId: system.systemId,
        galaxy: system.galaxy,
        government: system.government,
        economy: system.economy,
      };
    },
    systemsInRange(range: number): readonly number[] {
      const system = facts?.system;
      return system === undefined
        ? []
        : [...system.neighbourhood.inRange(range)];
    },
    distanceToSystem(systemId: number): number {
      return facts?.system?.neighbourhood.distanceTo(systemId) ?? -1;
    },
    routeTo(systemId: number): readonly number[] {
      const system = facts?.system;
      return system === undefined
        ? []
        : [...routeFromSystem(system.chart, system.systemId, systemId)];
    },
    stationAllegiance(id: EntityId): StationAllegiance | undefined {
      if (id === MAIN_STATION_ID) {
        return locate(id) === undefined ? undefined : "galcop";
      }
      const entity = world.store.get(id);
      if (entity === undefined) return undefined;
      // `oolite-priorityai.js:1332-1378` in order. No Wegolite body carries
      // an authored `allegiance` or turret subentities, so those two branches
      // never answer; the script's per-station cache is unobservable here
      // because the answer is a function of state that the reach never
      // changes for a station.
      let allegiance: StationAllegiance = "neutral";
      if (entity.scanClass === "CLASS_THARGOID") allegiance = "thargoid";
      else if (
        entity.scanClass === "CLASS_MILITARY" ||
        entity.scanClass === "CLASS_POLICE"
      ) {
        allegiance = "hunter";
      } else if (entity.bounty > 0) allegiance = "pirate";
      const station = locate(MAIN_STATION_ID);
      if (
        allegiance === "neutral" &&
        station !== undefined &&
        distanceSquared(station.position, entity.position) <
          AEGIS_NEUTRAL_RANGE * AEGIS_NEUTRAL_RANGE
      ) {
        allegiance = "galcop";
      }
      return allegiance;
    },
    equipment(id: EntityId, key: AiEquipmentKey): boolean {
      const entity = world.store.get(id);
      if (entity === undefined) return false;
      switch (key) {
        case "EQ_FUEL_INJECTION":
          return entity.hasInjectors;
        case "EQ_FUEL_SCOOPS":
        case "EQ_CARGO_SCOOPS": {
          const kind = shipKindOf(entity);
          return (
            kind !== undefined &&
            npcHasScoop(world.worldSeed, id, kind.hasScoop)
          );
        }
        case "EQ_ESCAPE_POD":
          // Oolite's `hasEscapePod` (`ShipEntity.m:3613-3616`): the fitting
          // roll, a stateless fork, unless the ship has abandoned (plan 32-10).
          return npcHasEscapePod(world, entity, facts?.system?.shipKinds);
        case "EQ_ECM":
        case "EQ_MISSILE":
          return false;
        default: {
          const _exhaustive: never = key;
          return _exhaustive;
        }
      }
    },
    fuel(id: EntityId): number {
      return world.store.get(id)?.fuel ?? 0;
    },
    damageAssessment(id: EntityId): number {
      const entity = world.store.get(id);
      // The player, the main station, the buoys, the planet, the sun, a dead
      // ship and every other id: 0 (see `WorldView.damageAssessment`).
      if (entity === undefined || entity.dead) return 0;
      const fuelTerm =
        entity.hasInjectors && entity.fuel < INJECTOR_LOW_FUEL ? 1 : 0;
      return D29_MISSILE_TERM + fuelTerm;
    },
    distanceTravelled(id: EntityId): number {
      // The player and the statics are not in the store and a dead ship has
      // left the universe: 0, as is every ship whose tree does not read the
      // odometer (it stays 0).
      const entity = world.store.get(id);
      return entity === undefined || entity.dead ? 0 : entity.odometer;
    },
    warhead(id: EntityId): WarheadView | undefined {
      const entity = world.store.get(id);
      if (entity === undefined || entity.dead) return undefined;
      const warhead = warheadFor(facts?.warheads, entity.specKey);
      if (warhead === undefined) return undefined;
      return {
        range: warhead.range,
        proximity: warhead.proximity,
        ecmAnswer: (source) =>
          warhead.ecmResponse === "hardened"
            ? ecmProofAnswer(world.worldSeed, id, player.tick, source)
            : "destroy",
      };
    },
    locationFromCode(code: LocationCode, random: () => number): Vec3 {
      // Every Wegolite system has a planet and a sun (PLANET_ID and SUN_ID
      // are fixed statics; no sun goes nova), so the code's own region.
      return locationFromLayout(layout, true, code, random);
    },
    heatInsulation(id: EntityId): number {
      return world.store.get(id)?.heatInsulation ?? 1;
    },
    randomSpatial(random: () => number): Vec3 {
      return randomSpatialFrom(random);
    },
    cargoSpace(id: EntityId): CargoSpaceView {
      if (id === PLAYER_ID) return playerHoldOf(facts?.playerHold);
      const entity = world.store.get(id);
      if (entity === undefined) return { capacity: 0, used: 0, available: 0 };
      const capacity = shipKindOf(entity)?.maxCargo ?? 0;
      const used = npcHoldCount(entity);
      // The room the scoop fills (`npcScoopFacts`), so an Anaconda is full at 200.
      const room = Math.min(capacity, MAX_ENTITY_CARGO);
      return { capacity, used, available: Math.max(0, room - used) };
    },
    holdComposition(id: EntityId): readonly HoldCommodityView[] {
      const entity = world.store.get(id);
      const system = facts?.system;
      if (
        entity === undefined ||
        npcHoldCount(entity) <= 0 ||
        system === undefined
      ) {
        return [];
      }
      // The one hold list a kill releases too (D-08, plan 24-06), never a draw
      // from the "ai" or "combat" stream.
      // A spawn pod counts 1 whatever its unit, as Oolite's template pods do
      // (`Universe.m:9334-9346`); a scooped pod, in front of them, is a real
      // container and counts its amount (`ShipEntity.m:11343`).
      const scooped = entity.holdScooped.length;
      const amounts = new Map<string, number>();
      currentHold(world, entity, system).forEach((pod, i) => {
        if (pod === null) return;
        const amount = i < scooped ? pod.amount : 1;
        amounts.set(pod.commodity, (amounts.get(pod.commodity) ?? 0) + amount);
      });
      // `cargoListForScripting` (`ShipEntity.m:7235-7267`) lists the market's
      // goods in order, each with a non-zero quantity in the hold; the first
      // goods entry of a key takes its sum.
      const hold: HoldCommodityView[] = [];
      for (const good of system.goods) {
        const quantity = amounts.get(good.key);
        if (quantity === undefined) continue;
        amounts.delete(good.key);
        hold.push({ commodity: good.key, quantity });
      }
      return hold;
    },
    hyperspaceMotor(id: EntityId): boolean {
      const entity = world.store.get(id);
      return (
        entity !== undefined && (shipKindOf(entity)?.hyperspaceMotor ?? false)
      );
    },
    wormhole(id: EntityId): WormholeView | undefined {
      if (id === NO_ENTITY) return undefined;
      for (const ship of world.store.live) {
        if (ship.dead || ship.ai === null) continue;
        const hole = heldWormhole(ship.ai);
        if (hole === null || hole.ref !== id) continue;
        return {
          id,
          position: { ...hole.position },
          expiryTime: hole.expiry,
          destination: hole.destination,
        };
      }
      return undefined;
    },
    marketCommodity(commodity: string): MarketCommodityView | undefined {
      const good = facts?.system?.goods.find((g) => g.key === commodity);
      return good === undefined
        ? undefined
        : {
            priceEconomic: good.priceEconomic,
            peakExport: good.peakExport,
            peakImport: good.peakImport,
          };
    },
    systems(id: EntityId): ShipSystemsView {
      const entity = world.store.get(id);
      return entity === undefined
        ? { home: -1, destination: -1 }
        : { home: entity.homeSystem, destination: entity.destinationSystem };
    },
    shipInRoleCategory(id: EntityId, category: string): boolean {
      const entity = world.store.get(id);
      return entity !== undefined && roleInCategoryOf(entity.role, category);
    },
    roleInCategory(role: string, category: string): boolean {
      return roleInCategoryOf(role, category);
    },
    safeCourse(
      self: EntityId,
      destination: Vec3,
      desiredRange: number,
    ): Vec3 | undefined {
      const ship = locate(self);
      if (ship === undefined || !isFiniteCourse(destination, desiredRange)) {
        return undefined;
      }
      return safeVectorFrom(
        ship,
        destination,
        desiredRange,
        courseBodies(self),
      );
    },
    courseHazard(
      self: EntityId,
      destination: Vec3,
      desiredRange: number,
    ): EntityId {
      const ship = locate(self);
      if (ship === undefined || !isFiniteCourse(destination, desiredRange)) {
        return NO_ENTITY;
      }
      return hazardOnRoute(ship, destination, desiredRange, courseBodies(self));
    },
    hasHostileTarget(id: EntityId): boolean {
      return hasHostileTargetOf(id);
    },
    alertCondition(id: EntityId): number {
      if (id === PLAYER_ID) return facts?.playerAlert ?? ALERT_GREEN;
      const entity = world.store.get(id);
      if (entity !== undefined) return entityAlertCondition(entity);
      // The main station's script reads its raw level (`OOJSStation.m:250-251`,
      // plan 25-12).
      if (id === MAIN_STATION_ID) return world.station.alert;
      // A live buoy: no target, no defense targets and no group, so
      // `realAlertCondition` is YELLOW.
      return scannerBody(id) === undefined ? ALERT_NONE : ALERT_YELLOW;
    },
    playerScore(): number {
      return facts?.playerScore ?? 0;
    },
    threatAssessment(id: EntityId, full: boolean): number {
      if (id === PLAYER_ID) {
        const hull = playerThreatHull();
        return hull === undefined ? 0 : shipThreatAssessment(hull, full);
      }
      const entity = world.store.get(id);
      if (entity !== undefined) {
        return shipThreatAssessment(entityThreatHull(entity), full);
      }
      // The main station and a live buoy: their shipdata hull and setup
      // accuracy (plan 25-12); a destroyed buoy is gone from the view.
      const hull = staticThreatHull(id);
      if (hull !== undefined) {
        const accuracy = staticAccuracy(world, id);
        return shipThreatAssessment(
          { ...hull, pilot: { kind: "npc", accuracy } },
          full,
        );
      }
      // Every other id, the planet and the sun included: 0 (see
      // `WorldView.threatAssessment`).
      return 0;
    },
    targetWeaponRange(id: EntityId): number {
      if (id === PLAYER_ID) return facts?.playerWeaponRange ?? 0;
      const entity = world.store.get(id);
      // The main station, the buoys, the planet, the sun, a dead ship and
      // every other id hold no weapon here (see `WorldView.targetWeaponRange`).
      return entity === undefined || entity.dead
        ? 0
        : loadedWeaponRangeOf(entity);
    },
    isFleeing(id: EntityId): boolean {
      // The player: `fleeingStatus >= PLAYER_FLEEING_CARGO` (OOJSShip.m:982-984).
      if (id === PLAYER_ID) return facts?.playerFleeing === true;
      const entity = world.store.get(id);
      return entity !== undefined && isFleeingEntity(entity);
    },
    defenseTargets(id: EntityId): readonly EntityId[] {
      if (id === MAIN_STATION_ID) return [...stationDefenseTargets()];
      const entity = world.store.get(id);
      return entity === undefined ? [] : [...defenseTargetsOf(entity)];
    },
    maxEscorts(id: EntityId): number {
      const ai = world.store.get(id)?.ai;
      return ai === undefined || ai === null ? 0 : packedMaxEscorts(ai);
    },
    groupAddedAsGroup(groupId: EntityId): boolean {
      return world.groups.some(
        (group) => group.id === groupId && group.addedAsGroup === true,
      );
    },
    groupMembers(groupId: EntityId): readonly EntityId[] {
      return groupMemberIdsOf(world, groupId);
    },
    escortsOf(mother: EntityId): readonly EntityId[] {
      return escortIdsOf(world, mother);
    },
    sharedParam<K extends SharedParamKey>(
      target: EntityId,
      key: K,
    ): SharedParamValues[K] | undefined {
      if (target === MAIN_STATION_ID) return stationSharedParam(key);
      // A dead or missing target has no component, so it reads `undefined`.
      return readSharedParam(world.store.get(target)?.ai, key);
    },
    playerRoleWeights(): readonly string[] {
      return Array.from(
        { length: PLAYER_ROLE_WEIGHT_COUNT },
        () => PLAYER_UNKNOWN_ROLE,
      );
    },
  };
}

/**
 * The view every step of the simulation makes: `createWorldView` with the
 * player's compiled hull radius and a required `law`, so a new call site cannot
 * forget the player's standing (K5). `law` is undefined only in a step without
 * a combat state. While the pod rides, the radius is the capsule's (Phase 31,
 * DEATH-02): Oolite's `setMesh:` at the eject (`PlayerEntity.m:5856-5860`).
 */
export function stepView(
  world: World,
  player: FlightState,
  layout: SystemLayout,
  law: PlayerLaw | undefined,
  facts: NpcStepFacts | undefined,
): WorldView {
  return createWorldView(
    world,
    player,
    layout,
    playerCollisionRadius(player.mode),
    law,
    facts,
  );
}
