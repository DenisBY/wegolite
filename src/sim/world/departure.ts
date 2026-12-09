// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The departure stand-in (WORLD-09, Phase 23 D-01, D-04): the docking half
 * and the launch half.
 *
 * Oolite's main station keeps a queue of docking ships, hands each a stack of
 * nine docking coordinates and pulls a ship in once it is 90 % inside the
 * slot. Wegolite keeps the station minimal (D2/D3), so this module stands in
 * for the station's side of a docking, behind one seam that a faithful
 * `StationEntity`/`DockEntity` port can replace:
 *
 * - `dockingInstructionsFor` answers an NPC's docking request
 *   (`ShipControl.requestDockingInstructions`; `requestDockingCoordinates`,
 *   `ShipEntityAI.m:486-553`, into `dockingInstructionsForShip:`,
 *   `DockEntity.m:249-403`). The first answer is Oolite's own pre-queue
 *   approach (`:268-292`); on the approach the stand-in hands out Oolite's
 *   on-axis corridor stages i = 5..0 with Oolite's distances, speeds, ranges
 *   and roll matching (`:403-416`), and advances a stage as `:328-388` does.
 *   It replaces the queue, `id_lock`, `HOLD_POSITION` and the queued off-axis
 *   stages i = 6..8 (the holding lanes). The stage-1 half-speed rule
 *   (`:334-335`) belongs to the outermost holding lane (i = 8, since
 *   `docking_stage = corridor_count - i`, `:493`), so it never applies here.
 * - `stepDepartures` is the pull-in: once `classifyCorridor` reports capture
 *   (90 % inside, `DockEntity.m:711-713`, `:766-768`) for a ship's pose,
 *   whether or not it holds docking instructions (Oolite's corridor test
 *   reads the pose alone), the ship leaves through
 *   `retireShip(world, id, "docked")` (`pullInShipIfPermitted:`, `enterDock:`,
 *   `DockEntity.m:776-783`, `ShipEntity.m:11706-11718`): no `shipDestroyed`,
 *   no debris, no credit.
 * - `launchFromStation` (plan 23-18, D-04) launches a ship from the slot as
 *   `DockEntity.launchShip:` does (`DockEntity.m:804-856`); `stepWorld` flies
 *   it out (`flyLaunching`), and `stepDepartures` ends the launch: the
 *   ship's initialisation think, then `shipLaunchedFromStation`
 *   (`ShipEntity.m:2355-2363`). The launch end lives in the engine side of
 *   the AI's `timers` param (`launchEndTick`), so no new entity field.
 * - `exitSystemFor` (plan 23-19, D-02) is an NPC's witchspace jump wherever
 *   its AI decides (`ShipControl.exitSystem`): Oolite's checks, then the exit
 *   through `retireShip(id, "jumped")`, and its group and escorts are given a
 *   virtual wormhole they enter by touching it (`stepDepartures`) or through
 *   `enterWormholeFor` before it collapses. The landing (D-03) is the
 *   native LAND_ON_PLANET behaviour (`../npc/behaviours/land.ts`) and its
 *   removal here through `retireShip(id, "landed")`.
 *
 * Where the instruction lives (no new hashed field, D-08): in the engine side
 * of the AI's `dock` param (`[station, stage, matchRotation, speed, range]`,
 * the `dockInstruction` accessor of `../ai/priority/state.ts`). Its stage
 * entry carries the station's per-ship state as well as Oolite's
 * `docking_stage`:
 *
 * - `0`: no instruction held;
 * - `UNLISTED` (-1): a pre-queue `APPROACH` is held and the ship is not on the
 *   approach list (it asked from beyond `SCANNER_MAX_RANGE`, `:272-275`);
 * - `LISTED_PRE_QUEUE` (-4): a pre-queue answer is held and the ship is on the
 *   approach list with stage 4 (i = 5) at the top of its stack (Oolite lists
 *   the ship before its `BACK_OFF`, side-point and 12.5 km answers, `:277`);
 * - 4..9: an `APPROACH_COORDINATES` answer for that `docking_stage`, which is
 *   also the top of the ship's stack.
 *
 * Both pre-queue codes report Oolite's `docking_stage` -1.
 *
 * Frames. Oolite's `launchVector` (the dock's forward, `:257`) is the port
 * frame's outward axis `k` (`../dock/port-frame.ts`) and the dock's position
 * (`absolutePositionForSubentity`) the frame's origin, the dock mouth. The
 * station rolls about that axis, so `k` does not depend on the station angle.
 * Wegolite's world is Oolite's with z negated: every distance and dot product
 * is the same number, and the side point's two cross products cancel the
 * reflection.
 *
 * Pure and total: no Three.js, no DOM, no draw. A request that cannot be
 * answered for its arguments returns null and writes nothing; the capture
 * pass looks at each live ship once per tick (T-23-35).
 */

import {
  dockInstruction,
  heldWormhole,
  isPriorityBuilt,
  launchEndTick,
  setDockInstruction,
  setHeldWormhole,
  setLaunchEndTick,
  setWormholeTargetUntil,
  wormholeTargetUntil,
} from "../ai/priority/state.js";
import type { DockInstruction, HeldWormhole } from "../ai/priority/state.js";
import { MAX_AI_TICK, TICKS_PER_SECOND, wakeTickAfter } from "../ai/time.js";
import type { AiComponent } from "../ai/types.js";
import { PLAYER_MASS_KG } from "../combat/constants.js";
import {
  apertureHalfExtents,
  classifyCorridor,
  dockSnapshot,
  slotTwistedForShip,
  wegoliteShipBox,
} from "../dock/corridor.js";
import { DOCK_DIMENSION_MAX, DockGeometryError } from "../dock/geometry.js";
import {
  isWitchspaceBlocked,
  NAV_BUOY_HULL_MASS,
  NAV_BUOY_MASS,
} from "../hyperspace/countdown.js";
import type { DockGeometry } from "../dock/geometry.js";
import { portFrame, portQuaternion } from "../dock/port-frame.js";
import type { PortFrame } from "../dock/port-frame.js";
import {
  add,
  axisAngle,
  cross,
  dot,
  mul,
  normalize,
  scale,
  sub,
  vec,
} from "../math.js";
import type { Quat, Vec3 } from "../math.js";
import { INJECTOR_SPEED_FACTOR, SCANNER_MAX_RANGE } from "../npc/constants.js";
import type { DockingSteer } from "../npc/dispatch.js";
import type { FlightState } from "../flight/state.js";
import { hasLanded, nearSurfaceBody } from "../npc/behaviours/land.js";
import { applyAttitude, applyThrust, canBurn } from "../npc/flight.js";
import { massFor, statsFor } from "../npc/stats.js";
import type { NpcFlightStats, NpcStepFacts } from "../npc/stats.js";
import { createRngState, rngNext } from "../rng.js";
import type { DockingInstructions } from "./control.js";
import { debrisMassOf } from "./debris.js";
import type { DebrisContent } from "./debris.js";
import type { SimEvent } from "../events.js";
import type { Entity, SpawnInit } from "./entity.js";
import { escortIdsOf, groupMemberIdsOf } from "./escort-order.js";
import {
  MAIN_STATION_ID,
  NO_ENTITY,
  PLAYER_ID,
  STATION_NAV_BUOY_ID,
  WITCHPOINT_BUOY_ID,
} from "./ids.js";
import type { EntityId } from "./ids.js";
import type { SystemLayout } from "./layout.js";
import { LAUNCH_DELAY_TICKS, MAX_UINT32, STATION_ALERT_RED } from "./limits.js";
import { retireShip } from "./retire.js";
import { precedesInSortedEntities } from "./ship-field.js";
import {
  buoyPosition,
  isBuoyDestroyed,
  isBuoySubentityAttached,
} from "./statics.js";
import type { BuoyKey } from "./statics.js";
import type { WorldView } from "./view.js";
import { postAiEvent, spawnEntity } from "./world.js";
import type { SpawnRefusal, World } from "./world.js";

/** A ship box in the dock geometry's frame (nose at -Z). */
export interface ShipBox {
  readonly min: Vec3;
  readonly max: Vec3;
}

/**
 * The station-side facts of one tick: the system layout, the main station's
 * port (`StepOptions.dock`), the station's roll angle at this tick
 * (`FlightState.stationAngle`), the compiled ship boxes in Oolite model axes
 * (the NPC records' `boundingBox`, through `NpcStepFacts.hulls`) and the
 * flight table. Built by `dockingPortOf`.
 */
export interface DockingPort {
  readonly layout: SystemLayout;
  readonly geometry: DockGeometry;
  readonly stationAngle: number;
  readonly hulls: NonNullable<NpcStepFacts["hulls"]>;
  readonly flight: NpcStepFacts["flight"];
  /** The Phase 12 compiled masses, `massFor`'s fallback (the launch occupancy test). */
  readonly masses?: NpcStepFacts["masses"];
  /** The debris models, whose masses the launch occupancy test weighs (`debrisMassOf`). */
  readonly debris?: DebrisContent;
}

/**
 * The port facts of a step, or undefined when the step has no port, no ship
 * boxes or a non-finite station angle: then the stand-in answers no request
 * and captures no ship.
 */
export function dockingPortOf(
  layout: SystemLayout,
  stationAngle: number,
  npc: NpcStepFacts | undefined,
): DockingPort | undefined {
  const geometry = npc?.dock;
  const hulls = npc?.hulls;
  if (geometry === undefined || hulls === undefined) return undefined;
  if (!Number.isFinite(stationAngle)) return undefined;
  const masses = npc?.masses;
  const debris = npc?.debris;
  return {
    layout,
    geometry,
    stationAngle,
    hulls,
    flight: npc?.flight,
    ...(masses === undefined ? {} : { masses }),
    ...(debris === undefined ? {} : { debris }),
  };
}

/** Stage code: a pre-queue `APPROACH` held, the ship not on the approach list. */
export const UNLISTED = -1;

/** Stage code: a pre-queue answer held, the ship listed with stage 4 on top. */
export const LISTED_PRE_QUEUE = -4;

/** Oolite's `docking_stage` of a pre-queue answer (`OOMakeDockingInstructions(..., -1)`). */
export const PRE_QUEUE_DOCKING_STAGE = -1;

/** One on-axis corridor stage (`DockEntity.m:405-416`, `:456-503`). */
export interface CorridorStage {
  /** `docking_stage = corridor_count - i` (`:493`). */
  readonly dockingStage: number;
  /** `corridor_distance[i]`, in port depths along the launch axis. */
  readonly distance: number;
  /** `corridor_speed[i]`. */
  readonly speed: number;
  /** `corridor_range[i]`. */
  readonly range: number;
  /** `corridor_rotate[i]`. */
  readonly matchRotation: boolean;
}

/**
 * Oolite's on-axis stages i = 5..0 in stack order (`DockEntity.m:405-416`):
 * `corridor_distance` {9, 7, 5, 3, 1, -1}, `corridor_speed`
 * {128, 96, 128, 128, 96, 96}, `corridor_range` {6, 4, 4, 6, 12, 24} and
 * `corridor_rotate` {0, 0, 1, 1, 1, 1}. Their `corridor_offset` is 0, so
 * every point lies on the slot axis. The holding lanes i = 6..8 are dropped.
 */
export const ON_AXIS_STAGES: readonly CorridorStage[] = Object.freeze([
  { dockingStage: 4, distance: 9, speed: 128, range: 6, matchRotation: false },
  { dockingStage: 5, distance: 7, speed: 96, range: 4, matchRotation: false },
  { dockingStage: 6, distance: 5, speed: 128, range: 4, matchRotation: true },
  { dockingStage: 7, distance: 3, speed: 128, range: 6, matchRotation: true },
  { dockingStage: 8, distance: 1, speed: 96, range: 12, matchRotation: true },
  { dockingStage: 9, distance: -1, speed: 96, range: 24, matchRotation: true },
]);

/** The top of the stand-in's stack when a ship is listed: stage 4 (i = 5). */
const FIRST_STAGE = 4;

/** Beyond this distance from the dock a ship is not listed (`:272`). */
const LISTING_RANGE = SCANNER_MAX_RANGE;
/** `BACK_OFF` inside `1000 + station radius + ship radius` (`:279`). */
const BACK_OFF_MARGIN = 1000;
/** The side point lies `station radius + 5000` from the dock (`:286`). */
const SIDE_POINT_MARGIN = 5000;
/** "long way off - approach more closely" (`:289`). */
const LONG_WAY_OFF = 12500;
/** The pre-queue ranges (`:273`, `:280`, `:286`, `:291`). */
const APPROACH_RANGE = 10000;
const BACK_OFF_RANGE = 5000;
const SIDE_POINT_RANGE = 1000;
/**
 * `requestDockingCoordinates` asks only within 2.5 scanner ranges of the
 * station, unless the ship already holds instructions
 * (`SCANNER_MAX_RANGE2 * 6.25`, `ShipEntityAI.m:513`).
 */
const REQUEST_RANGE2 = SCANNER_MAX_RANGE * SCANNER_MAX_RANGE * 6.25;

function isFiniteVec(v: Vec3): boolean {
  return Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
}

/** A unit vector, or zero for a zero vector (`HPvector_normal`). */
function unit(v: Vec3): Vec3 {
  const length2 = dot(v, v);
  if (!(length2 > 0)) return vec(0, 0, 0);
  return scale(v, 1 / Math.sqrt(length2));
}

/**
 * The ship's box in the dock geometry's frame, or undefined when its kind has
 * no compiled box or the box is unusable (non-finite, or an extent that is
 * not positive or exceeds `DOCK_DIMENSION_MAX`).
 */
export function shipBoxOf(
  port: DockingPort,
  entity: Entity,
): ShipBox | undefined {
  return shipBoxOfKind(port, entity.specKey);
}

/** `shipBoxOf` for a ship kind, before any entity of it exists. */
function shipBoxOfKind(
  port: DockingPort,
  specKey: string,
): ShipBox | undefined {
  const hull = port.hulls.get(specKey);
  if (hull === undefined) return undefined;
  const box = wegoliteShipBox(hull.boundingBox);
  if (!isFiniteVec(box.min) || !isFiniteVec(box.max)) return undefined;
  const extents = [
    box.max.x - box.min.x,
    box.max.y - box.min.y,
    box.max.z - box.min.z,
  ];
  const usable = extents.every(
    (extent) => extent > 0 && extent <= DOCK_DIMENSION_MAX,
  );
  return usable ? box : undefined;
}

/** The port geometry with this ship's box and aperture, or undefined when no aperture fits it. */
function shipGeometry(
  port: DockingPort,
  box: ShipBox,
): DockGeometry | undefined {
  try {
    const corridor = apertureHalfExtents(port.geometry.port, {
      width: box.max.x - box.min.x,
      height: box.max.y - box.min.y,
    });
    return { ...port.geometry, ship: box, corridor };
  } catch (error) {
    // The geometry is validated at its boundary: what is left is a box too
    // large for the port's growth cap, and such a ship fits no aperture.
    if (error instanceof DockGeometryError) return undefined;
    throw error;
  }
}

/** The stage point `distance` port depths out along the launch axis. */
function stagePoint(frame: PortFrame, depth: number, distance: number): Vec3 {
  // `rz = port_depth * corridor_distance[i]` (`:457-461`). Oolite adds
  // `port_corridor` to `corridor_length` only after `rz` is stored
  // (`:489-491`), so no stage point includes it: an upstream quirk, ported
  // as it is.
  return add(frame.origin, scale(frame.k, depth * distance));
}

/** The answer of the station and its stage code. */
interface StationAnswer {
  readonly instructions: DockingInstructions;
  readonly code: number;
}

function answerOf(
  aiMessage: DockingInstructions["aiMessage"],
  destination: Vec3,
  speed: number,
  range: number,
  matchRotation: boolean,
  code: number,
): StationAnswer {
  return {
    instructions: {
      aiMessage,
      destination,
      speed,
      range,
      matchRotation,
      dockingStage: code > 0 ? code : PRE_QUEUE_DOCKING_STAGE,
    },
    code,
  };
}

/** The on-axis stage with `docking_stage` `stage`, or undefined past the last. */
function stageOf(stage: number): CorridorStage | undefined {
  return ON_AXIS_STAGES[stage - FIRST_STAGE];
}

/**
 * `dockingInstructionsForShip:` (`DockEntity.m:249-403`) with the queue
 * replaced: the pre-queue answers for a ship not yet listed, then the on-axis
 * stack. Null where Oolite returns nil: past the last stage (`:342-346`).
 */
function stationAnswer(
  port: DockingPort,
  entity: Entity,
  held: DockInstruction | null,
  maxFlightSpeed: number,
): StationAnswer | null {
  const frame = portFrame(port.layout, port.stationAngle);
  const dock = frame.origin;
  const code = held?.stage ?? 0;
  let top = code > 0 ? code : FIRST_STAGE;
  if (code === 0 || code === UNLISTED) {
    const delta = sub(entity.position, dock);
    const distance = Math.sqrt(dot(delta, delta));
    if (distance > LISTING_RANGE) {
      // too far away: not listed yet (`:272-275`)
      return answerOf(
        "APPROACH",
        dock,
        maxFlightSpeed,
        APPROACH_RANGE,
        false,
        UNLISTED,
      );
    }
    // listed from here on (`:277`)
    const stationRadius = port.layout.station.radius;
    if (distance < BACK_OFF_MARGIN + stationRadius + entity.radius) {
      return answerOf(
        "BACK_OFF",
        dock,
        maxFlightSpeed,
        BACK_OFF_RANGE,
        false,
        LISTED_PRE_QUEUE,
      );
    }
    if (dot(frame.k, delta) < 0) {
      // from the wrong side: a point to the side of the station (`:282-287`).
      // `HPcross_product` normalises (a zero product stays zero) and
      // `OOHPVectorTowards` scales without normalising.
      const towards = unit(cross(unit(delta), frame.k));
      const side = unit(cross(frame.k, towards));
      const point = add(dock, scale(side, stationRadius + SIDE_POINT_MARGIN));
      return answerOf(
        "APPROACH",
        point,
        maxFlightSpeed,
        SIDE_POINT_RANGE,
        false,
        LISTED_PRE_QUEUE,
      );
    }
    if (distance > LONG_WAY_OFF) {
      return answerOf(
        "APPROACH",
        dock,
        maxFlightSpeed,
        APPROACH_RANGE,
        false,
        LISTED_PRE_QUEUE,
      );
    }
    top = FIRST_STAGE;
  }

  const current = stageOf(top);
  if (current === undefined) return null;
  const depth = port.geometry.port.depth;
  const point = stagePoint(frame, depth, current.distance);
  // within `2 x rangeAdvised + collision_radius` of the point (`:328-331`)
  const allowed = 2 * current.range + entity.radius;
  const offset = sub(entity.position, point);
  if (dot(offset, offset) > allowed * allowed) {
    // not there yet: the same coordinates again, with `match_rotation` NO
    // (`:333-338`)
    return answerOf(
      "APPROACH_COORDINATES",
      point,
      current.speed,
      current.range,
      false,
      top,
    );
  }
  // reached: the next coordinates, or nil past the last (`:342-346`, `:384`)
  const next = stageOf(top + 1);
  if (next === undefined) return null;
  return answerOf(
    "APPROACH_COORDINATES",
    stagePoint(frame, depth, next.distance),
    next.speed,
    next.range,
    next.matchRotation,
    next.dockingStage,
  );
}

/**
 * Answer the ship `id`'s docking request to `station` and make the ship recall
 * the answer (`requestDockingCoordinates` and `recallDockingInstructions`,
 * `ShipEntityAI.m:486-553`): the instruction goes into the AI's `dock` slot,
 * and the destination, the desired speed (at most the ship's
 * `maxFlightSpeed`), the desired range and the station as target into the
 * ship. Returns the answer, or null when there is none, and then any held
 * instruction is dropped (`DESTROY(dockingInstructions)`, `:528`): a ship
 * holding none beyond 2.5 scanner ranges of the station, or past the last
 * stage.
 *
 * Refused, returning null and writing nothing: an id that is not a live ship
 * with a priority-built AI (the component that has the `dock` slot), a
 * `station` that is not the main station (the only station with a port), and
 * a ship whose kind has no usable box.
 */
export function dockingInstructionsFor(
  world: World,
  port: DockingPort,
  id: EntityId,
  station: EntityId,
): DockingInstructions | null {
  const entity = world.store.get(id);
  if (entity === undefined || entity.kind !== "ship") return null;
  const ai = entity.ai;
  if (ai === null || !isPriorityBuilt(ai)) return null;
  if (station !== MAIN_STATION_ID) return null;
  if (shipBoxOf(port, entity) === undefined) return null;

  const held = dockInstruction(ai);
  const fromStation = sub(port.layout.station.position, entity.position);
  if (held === null && !(dot(fromStation, fromStation) < REQUEST_RANGE2)) {
    return null;
  }
  const maxFlightSpeed = statsFor(port.flight, entity.specKey).maxFlightSpeed;
  const given = stationAnswer(port, entity, held, maxFlightSpeed);
  if (given === null) {
    setDockInstruction(ai, null);
    return null;
  }
  const { instructions, code } = given;
  setDockInstruction(ai, {
    stage: code,
    matchRotation: instructions.matchRotation ? 1 : 0,
    speed: instructions.speed,
    range: instructions.range,
  });
  recall(entity, instructions, maxFlightSpeed);
  return instructions;
}

/**
 * `recallDockingInstructions` (`ShipEntityAI.m:536-553`): the destination,
 * `desired_speed = fmin(speed, maxFlightSpeed)`, the desired range, and
 * `addTarget:` the station (`ShipEntity.m:8655-8666`: the target replaces a
 * held wormhole and restarts the tracking curve, which the world step starts
 * after the final drain, as `ShipControl.setTarget`'s does).
 */
function recall(
  entity: Entity,
  instructions: DockingInstructions,
  maxFlightSpeed: number,
): void {
  const nav = entity.nav;
  nav.destination = { ...instructions.destination };
  nav.desiredSpeed = Math.min(instructions.speed, maxFlightSpeed);
  nav.desiredRange = instructions.range;
  const ai = entity.ai;
  if (ai !== null && wormholeTargetUntil(ai) !== 0) {
    setWormholeTargetUntil(ai, 0);
  }
  nav.targetId = MAIN_STATION_ID;
  entity.steer.trackingCount = 0;
}

/**
 * What the native steering reads of a ship holding docking instructions
 * (`trackDestination:retreat:` and `behaviour_fly_to_destination:`): the held
 * `docking_stage`, `docking_match_rotation`, the instruction's speed, the
 * port's up vector for this ship (`portUpVectorForShip:`,
 * `DockEntity.m:563-572`: the port's up, or its right when exactly one of the
 * slot and the ship is taller than wide) and the station's roll rate (its
 * `flightRoll`). Undefined for a ship holding none or whose kind has no
 * usable box, which then steers as any other.
 */
export function dockingSteerFor(
  port: DockingPort,
  entity: Entity,
): DockingSteer | undefined {
  const ai = entity.ai;
  if (ai === null) return undefined;
  const held = dockInstruction(ai);
  if (held === null) return undefined;
  const box = shipBoxOf(port, entity);
  if (box === undefined) return undefined;
  const frame = portFrame(port.layout, port.stationAngle);
  const twisted = slotTwistedForShip(port.geometry.port, {
    width: box.max.x - box.min.x,
    height: box.max.y - box.min.y,
  });
  return {
    dockingStage: held.stage > 0 ? held.stage : PRE_QUEUE_DOCKING_STAGE,
    matchRotation: held.matchRotation === 1,
    speed: held.speed,
    portUp: twisted ? frame.i : frame.j,
    stationRoll: port.layout.stationRollRadPerSec,
  };
}

/**
 * Whether the ship's pose is 90 % inside the slot: `classifyCorridor`'s
 * capture (`DockEntity.m:711`, `:766`) with the ship's own box and aperture.
 */
export function isCaptured(port: DockingPort, entity: Entity): boolean {
  const box = shipBoxOf(port, entity);
  if (box === undefined) return false;
  const geometry = shipGeometry(port, box);
  if (geometry === undefined) return false;
  const snapshot = dockSnapshot(
    port.layout,
    entity,
    geometry,
    port.stationAngle,
  );
  return classifyCorridor(snapshot, geometry).capture;
}

/**
 * What the world step lends `stepDepartures` for the launch ends (plan 23-18,
 * D-04): the step's tick, its think path for one ship (`invoke` and the
 * per-think drain, so the initialisation think runs exactly as a spawned
 * ship's does) and its drain from a queue watermark.
 */
export interface LaunchEndHooks {
  readonly tick: number;
  readonly think: (entity: Entity) => void;
  readonly drain: (from: number) => void;
  /**
   * The ships near a stellar surface when the tick began
   * (`nearSurfaceShips`; plan 23-19): Oolite's `isNearPlanetSurface` as the
   * previous check left it, from which `approachingPlanetSurface` is the
   * transition.
   */
  readonly nearSurface: ReadonlySet<EntityId>;
  /**
   * `Ship.roleIsInCategory(role, category)` as the step's view answers it
   * (plan 25-14): the docking count reads a docking ship's role categories.
   */
  readonly roleInCategory: (role: string, category: string) => boolean;
}

/**
 * The departures of one tick, after the final AI drain:
 *
 * 1. The launch ends (plan 23-18, D-04; `ShipEntity.m:2355-2363`): every live
 *    ship whose launch end tick has come (`tick >= launchEndTick`, the tick
 *    `wakeTickAfter` gave for Oolite's strict `getTime > launch_time +
 *    launch_delay`) has its launch end cleared, runs its initialisation think
 *    through `hooks.think` (Oolite's `aiStarted`), and only then is sent
 *    `shipLaunchedFromStation` with the station as `a`, which `hooks.drain`
 *    delivers at once, in the same tick, as Oolite's synchronous script
 *    events are. Ascending id over a length snapshot of the live list.
 * 2. The pull-in (`DockEntity.m:711-713`, `:766-768`,
 *    `pullInShipIfPermitted:`, `:776-783`): every live ship whose pose is
 *    captured, with or without docking instructions (an escort following its
 *    mother in, a ship whose instruction was just dropped), leaves through
 *    `retireShip(world, id, "docked")`, in ascending
 *    id over a length snapshot, and moves the station's launch block 6 s
 *    ahead. Only with the step's port facts. The commit that follows emits its
 *    `entityRemoved`.
 * 3. The followers' wormholes (plan 23-19, D-02, `stepWormholes`): a held
 *    wormhole that has collapsed is dropped; a ship that touches its wormhole
 *    is sucked in and leaves as jumped.
 * 4. The landings (plan 23-19, D-03, `stepLandings`): a landing ship wholly
 *    inside the planet leaves as landed, and a ship entering the
 *    near-surface zone is sent `approachingPlanetSurface`. The events of 3
 *    and 4 are delivered at once through `hooks.drain`.
 */
export function stepDepartures(
  world: World,
  exit: ExitFacts,
  port: DockingPort | undefined,
  hooks: LaunchEndHooks,
): void {
  endLaunches(world, hooks);
  captureDockingShips(world, port, hooks);
  // The followers' wormholes (plan 23-19, D-02): a ship sucked in with more
  // than one escort wormholes them, and their suggestions are delivered now.
  const watermark = world.aiQueue.length;
  stepWormholes(world, exit, hooks.tick);
  stepLandings(world, exit, hooks.nearSurface);
  if (world.aiQueue.length > watermark) hooks.drain(watermark);
}

/**
 * The ids of the live ships with a priority-built AI whose position lies near
 * a stellar surface (`nearSurfaceBody`), read at the start of a tick: the
 * "before" of `approachingPlanetSurface` (plan 23-19). Stateless: the near
 * state at the start of a tick is the one the previous tick ended with, so
 * no flag is stored (D-08).
 */
export function nearSurfaceShips(
  world: World,
  layout: SystemLayout,
): ReadonlySet<EntityId> {
  const near = new Set<EntityId>();
  for (const entity of world.store.live) {
    if (!isSurfaceWatcher(entity)) continue;
    if (
      nearSurfaceBody(entity.position, layout.planet, layout.sun) !== NO_ENTITY
    ) {
      near.add(entity.id);
    }
  }
  return near;
}

/** A live ship whose AI hears `approachingPlanetSurface`: priority-built only, so no Phase 14 or 17 world moves. */
function isSurfaceWatcher(entity: Entity): boolean {
  return (
    !entity.dead &&
    entity.kind === "ship" &&
    entity.ai !== null &&
    isPriorityBuilt(entity.ai)
  );
}

/**
 * The landings of one tick (plan 23-19, D-03), ascending id over a length
 * snapshot:
 *
 * - a ship in LAND_ON_PLANET that is wholly inside the main planet
 *   (`distance + collisionRadius < planet radius`, `ShipEntity.m:4981-4985`)
 *   leaves through `retireShip(id, "landed")` (`landOnPlanet:`,
 *   `:12219-12233`; its `shipLandedOnPlanet` goes to a ship that has left
 *   and is not posted): no `shipDestroyed`, no debris, no credit. Oolite
 *   tests it at the start of the behaviour's update, before the ship moves;
 *   here at the end of the tick, after the move, which is the same position;
 * - a ship with a priority-built AI that is near a stellar surface now and
 *   was not when the tick began is sent `approachingPlanetSurface` with the
 *   body (`checkForAegis`, `ShipEntity.m:6679-6686`). Oolite checks every
 *   100 m travelled near a planet (every 1 km in open space, `:2318-2332`),
 *   Wegolite every tick, so the event can come a little earlier.
 */
function stepLandings(
  world: World,
  exit: ExitFacts,
  nearBefore: ReadonlySet<EntityId>,
): void {
  const { planet, sun } = exit.layout;
  const live = world.store.live;
  const n = live.length;
  for (let i = 0; i < n; i += 1) {
    const entity = live[i];
    if (entity === undefined || entity.dead || entity.kind !== "ship") continue;
    if (
      entity.nav.behaviour === "LAND_ON_PLANET" &&
      hasLanded(entity, planet)
    ) {
      retireShip(world, entity.id, "landed");
      continue;
    }
    if (!isSurfaceWatcher(entity) || nearBefore.has(entity.id)) continue;
    const body = nearSurfaceBody(entity.position, planet, sun);
    if (body !== NO_ENTITY) {
      postAiEvent(world, {
        to: entity.id,
        name: "approachingPlanetSurface",
        a: body,
      });
    }
  }
}

/** The pull-in pass of `stepDepartures`; nothing without the step's port facts. */
function captureDockingShips(
  world: World,
  port: DockingPort | undefined,
  hooks: LaunchEndHooks,
): void {
  if (port === undefined) return;
  const live = world.store.live;
  const n = live.length;
  for (let i = 0; i < n; i += 1) {
    const entity = live[i];
    if (entity === undefined || entity.dead || entity.kind !== "ship") continue;
    // The pose alone decides, as in the C: `shipIsInDockingCorridor:` calls
    // `pullInShipIfPermitted:` for any ship 90 % inside the lane or the band,
    // and the collision stage exempts every such ship from the station's hull
    // (`visitDockingCorridor`), so a ship without instructions must not stay
    // parked in the lane (review finding F1).
    if (!isCaptured(port, entity)) continue;
    retireShip(world, entity.id, "docked");
    countDockedShip(world, entity, hooks);
    // `noteDockedShip:` into `noteDockingForShip:` (`StationEntity.m:1022-1038`,
    // `DockEntity.m:525-532`): "avoid clashes with outgoing ships". The
    // player never holds docking clearance in Wegolite, so the `:1027` guard
    // always lets the station write it.
    blockLaunches(world, hooks.tick, LAUNCH_DELAY_TICKS);
  }
}

/**
 * `addShipToStationCount:` (`StationEntity.m:1068-1081`) for the launch
 * counter (plan 25-14): a docking shuttle or trader is not counted against it
 * (its own counts are cuts); a police ship by scan class (`isPolice`) that is
 * no escort by role category, or a ship with the primary role `defense_ship`,
 * lowers `World.station.launched` by one, never below 0. A ship that dies is
 * never counted here, so a death does not lower it.
 */
function countDockedShip(
  world: World,
  entity: Entity,
  hooks: LaunchEndHooks,
): void {
  const inCategory = (category: string): boolean =>
    hooks.roleInCategory(entity.role, category);
  if (inCategory("oolite-shuttle") || inCategory("oolite-trader")) return;
  const police =
    entity.scanClass === "CLASS_POLICE" && !inCategory("oolite-escort");
  if (!police && entity.role !== "defense_ship") return;
  const station = world.station;
  if (station.launched > 0) station.launched -= 1;
}

/**
 * The station's `abortAllDockings` write of the launch block (plan 25-14,
 * `DockEntity.m:126`): `last_launch_time` becomes now, so no ship leaves in
 * the next 6 s, through the one write of the block. The player never holds
 * docking clearance in Wegolite, so its extra time (`:105-121`) is always 0.
 */
export function holdLaunchesAfterAbort(world: World, tick: number): void {
  if (!isTick(tick)) return;
  blockLaunches(world, tick, LAUNCH_DELAY_TICKS);
}

function endLaunches(world: World, hooks: LaunchEndHooks): void {
  const live = world.store.live;
  const n = live.length;
  for (let i = 0; i < n; i += 1) {
    const entity = live[i];
    if (entity === undefined || entity.dead || entity.kind !== "ship") continue;
    const ai = entity.ai;
    if (ai === null) continue;
    const end = launchEndTick(ai);
    if (end === 0 || hooks.tick < end) continue;
    setLaunchEndTick(ai, 0);
    hooks.think(entity);
    const watermark = world.aiQueue.length;
    postAiEvent(world, {
      to: entity.id,
      name: "shipLaunchedFromStation",
      a: MAIN_STATION_ID,
    });
    hooks.drain(watermark);
  }
}

// ---------------------------------------------------------------------------
// The launch (plan 23-18, D-04)

/**
 * Whether `entity` is still launching: its AI holds a launch end (Oolite's
 * `STATUS_LAUNCHING`, which lasts until the launch end, `ShipEntity.m:2355`).
 */
export function isLaunching(entity: Entity): boolean {
  return entity.ai !== null && launchEndTick(entity.ai) !== 0;
}

/**
 * One update of a launching ship (`ShipEntity.m:2364-2370`): it ignores its
 * behaviour and keeps moving, with no yaw (Wegolite's steering has none), the
 * attitude step (the station's roll it was given, no pitch) and the thrust
 * ramp, which holds the launch speed. No draw: the steering's lazy accuracy
 * and its tracking curve wait for the launch end.
 */
export function flyLaunching(
  entity: Entity,
  stats: NpcFlightStats,
  dt: number,
): void {
  applyAttitude(entity, dt);
  applyThrust(entity, stats, dt);
}

/** Why `launchFromStation` launched nothing (no state changed). */
export const LAUNCH_REFUSALS = [
  "malformed",
  "notShip",
  "notPriority",
  "noBox",
  "noSpeed",
] as const;

export type LaunchRefusal = (typeof LAUNCH_REFUSALS)[number] | SpawnRefusal;

/**
 * The result of a launch: the new ship's id; a wait while the slot is not
 * clear, with the tick from which a retry can succeed (the station's launch
 * block); or a refusal.
 */
export type LaunchResult =
  | { readonly kind: "launched"; readonly id: EntityId }
  | { readonly kind: "wait"; readonly retryTick: number }
  | { readonly kind: "refused"; readonly reason: LaunchRefusal };

function isTick(tick: number): boolean {
  return Number.isSafeInteger(tick) && tick >= 0 && tick <= MAX_UINT32;
}

/** `STATION_DELAY_BETWEEN_LAUNCHES` (`StationEntity.h:43`), 6 s, in ticks (defined in `./limits.ts`). */
export { LAUNCH_DELAY_TICKS };

/** `STATION_LAUNCH_RETRY_INTERVAL` (`StationEntity.h:45`), 2 s, in ticks. */
export const LAUNCH_RETRY_TICKS = 240;

/** `dockingCorridorIsEmpty` counts only bodies over this mass in kg (`DockEntity.m:931`). */
const OCCUPANT_MIN_MASS = 1000;
/** Within 5 km of the station, squared (`d2 < 25000000`, `:939`). */
const OCCUPANT_STATION_RANGE2 = 25_000_000;
/** Within 2 km of the port entrance, squared (`d2 < 4000000`, `:944`). */
const OCCUPANT_PORT_RANGE2 = 4_000_000;
/** Inside the cone around the launch vector (`vdp > 0.86`, `:957`). */
const OCCUPANT_CONE_COS = 0.86;

/**
 * Move the station's launch block to `tick + delayTicks` (held to the uint32
 * bound), Oolite's write of `last_launch_time`.
 */
function blockLaunches(world: World, tick: number, delayTicks: number): void {
  world.station.launchBlockedUntil = Math.min(MAX_UINT32, tick + delayTicks);
}

/**
 * The player's own launch from the main station (plan 25-14; todo
 * `2026-12-02-player-launch-and-dock-block-npc-launches`): `leaveDock:` calls
 * `[station launchShip:self]` (`PlayerEntity.m:6467`), which sets
 * `last_launch_time` (`DockEntity.m:846`), so the slot is blocked 6 s ahead of
 * `tick`, the tick of the launch step, through the one write of the block. The
 * session calls it right after the launch creates the world, and only with
 * traffic on, so a world without traffic hashes as before. The player's
 * docking needs no write: the `docked` event ends the world, and the next
 * launch makes a new one whose own block is later.
 */
export function notePlayerLaunch(world: World, tick: number): void {
  if (!isTick(tick)) return;
  blockLaunches(world, tick, LAUNCH_DELAY_TICKS);
}

/**
 * A station launch the world could not take (plan 25-14): the spawn was
 * refused at the entity cap, so the queue keeps its entry and the slot is
 * blocked `LAUNCH_RETRY_TICKS` (2 s) ahead of `tick`, as a slot with a body in
 * it is (`DockEntity.m:959`), through the one write of the block. The queue
 * then tries again at that tick and not before. Oolite has no entity cap, so
 * the launch rules' FIDELITY row names this retry.
 */
export function deferLaunch(world: World, tick: number): void {
  if (!isTick(tick)) return;
  blockLaunches(world, tick, LAUNCH_RETRY_TICKS);
}

/** What the occupancy test reads of the player: where it is and whether it is docked. */
export type LaunchPlayer = Pick<FlightState, "position" | "mode">;

/**
 * Whether a body at `position` blocks the slot (`DockEntity.m:939-957`):
 * within 5 km of the station, within 2 km of the port entrance and inside the
 * `cos > 0.86` cone around the launch vector. A body exactly at the entrance
 * takes Oolite's fallback direction `z = 1`, Wegolite's -z. A non-finite
 * position compares false everywhere and never blocks.
 */
function inLaunchCone(
  port: DockingPort,
  frame: PortFrame,
  position: Vec3,
): boolean {
  const fromStation = sub(position, port.layout.station.position);
  if (!(dot(fromStation, fromStation) < OCCUPANT_STATION_RANGE2)) return false;
  const fromPort = sub(position, frame.origin);
  const d2 = dot(fromPort, fromPort);
  if (!(d2 < OCCUPANT_PORT_RANGE2)) return false;
  const direction = d2 > 0 ? scale(fromPort, 1 / Math.sqrt(d2)) : vec(0, 0, -1);
  return dot(frame.k, direction) > OCCUPANT_CONE_COS;
}

/**
 * Oolite's `dockingCorridorIsEmpty` (`DockEntity.m:906-971`), clause by
 * clause, at `tick`:
 *
 * 1. Not empty while the launch block lies ahead (`unitime < last_launch_time
 *    + STATION_DELAY_BETWEEN_LAUNCHES`, `:910`): `tick < launchBlockedUntil`.
 *    An absent block never holds.
 * 2. Not empty while the player has reserved this dock (`:916-919`): never in
 *    Wegolite, which has no docking clearance request, so a constant false.
 * 3. Not empty when a body over 1000 kg (`:931`) that is not docked lies within
 *    5 km of the station, within 2 km of the port entrance and inside the
 *    `cos > 0.86` cone around the launch vector (`:939-957`); the player
 *    counts unless the station is at red alert. Oolite weighs every `isShip`
 *    entity, and its wreckage, pods and plates are ShipEntities, so the bodies
 *    are every live store entity with a mass (`occupantMassOf`: the NPC ships
 *    from the flight table, the wrecks, pods and plates from the debris
 *    models), the player (`PLAYER_MASS_KG`, not while docked) and each buoy
 *    still standing (over 690 t). The one mass test sorts them as in Oolite: a
 *    pod (993 kg) or a plate (273 kg) never blocks, a wreck blocks when its
 *    victim was heavy enough (a tenth of the victim's mass, 0.75 to 1.25 times
 *    that). A block moves the launch block 2 s ahead (Oolite's `now - 6 s +
 *    2 s`, `:959`), so the retry comes 2 s later.
 *
 * Total: arbitrary positions, ticks and records never make it throw; the only
 * write is the block, a uint32 tick.
 */
export function dockingCorridorIsEmpty(
  world: World,
  port: DockingPort,
  player: LaunchPlayer,
  tick: number,
): boolean {
  const blockedUntil = world.station.launchBlockedUntil;
  if (blockedUntil !== undefined && tick < blockedUntil) return false;
  if (playerReservedDock()) return false;

  const frame = portFrame(port.layout, port.stationAngle);
  const facts: NpcStepFacts = {
    ...(port.flight === undefined ? {} : { flight: port.flight }),
    ...(port.masses === undefined ? {} : { masses: port.masses }),
  };
  let occupied = false;
  const live = world.store.live;
  for (let i = 0; i < live.length && !occupied; i += 1) {
    const entity = live[i];
    if (entity === undefined || entity.dead) continue;
    if (!(occupantMassOf(entity, facts, port.debris) > OCCUPANT_MIN_MASS)) {
      continue;
    }
    occupied = inLaunchCone(port, frame, entity.position);
  }
  if (
    !occupied &&
    world.station.alert < STATION_ALERT_RED &&
    player.mode !== "docked"
  ) {
    occupied = inLaunchCone(port, frame, player.position);
  }
  for (const key of BUOY_KEYS) {
    if (occupied) break;
    if (isBuoyDestroyed(world, key)) continue;
    occupied = inLaunchCone(port, frame, buoyPosition(world, port.layout, key));
  }
  if (!occupied) return true;
  if (isTick(tick)) blockLaunches(world, tick, LAUNCH_RETRY_TICKS);
  return false;
}

/**
 * The mass in kg `dockingCorridorIsEmpty` weighs a store entity by (Oolite's
 * `[entity mass]` of an `isShip` entity, `DockEntity.m:931`), 0 when it has
 * none the step knows:
 * - a ship or a missile: its flight-table mass (`massFor`, 0 for an unknown
 *   kind);
 * - a pod, a plate or a wreck: its model mass scaled by the cube of its
 *   radius (`debrisMassOf`), 0 without the debris content;
 * - a station: 0. Oolite skips the main station itself (`ship != station`,
 *   `:939`); the main station is a static, outside the store, and no other
 *   station is spawned, so a stored station is never weighed.
 */
function occupantMassOf(
  entity: Entity,
  facts: NpcStepFacts,
  debris: DebrisContent | undefined,
): number {
  switch (entity.kind) {
    case "ship":
    case "missile":
      return massFor(facts, entity.specKey);
    case "cargo":
    case "wreckage":
      return debris === undefined ? 0 : (debrisMassOf(entity, debris) ?? 0);
    case "station":
      return 0;
    default: {
      const _exhaustive: never = entity.kind;
      return _exhaustive;
    }
  }
}

/**
 * The player-reserved dock clause (`DockEntity.m:916-919`): the player
 * reserves a dock only by requesting docking clearance, which Wegolite does
 * not have, so it never holds.
 */
function playerReservedDock(): boolean {
  return false;
}

/** The two buoys, the statics `dockingCorridorIsEmpty` also weighs (`isShip`, over 1000 kg). */
const BUOY_KEYS: readonly BuoyKey[] = ["witchpoint", "navBuoy"];

/** The bound of `portCorridor`'s loop. */
const MAX_CORRIDOR_STEPS = 4096;

/**
 * Oolite's `port_corridor` (`setDimensionsAndCorridor:`,
 * `DockEntity.m:1046-1055`): from the dock's position, step outward by the
 * port depth while the point is inside the station's bounding box; the
 * distance stepped. The dock lies `dockOffset` out on the station's axis
 * (x = y = 0, inside the box's x and y spans), and the hull box is
 * station-local with +Z inward, so its outward face is at `-hull.zMin` and its
 * inward one at `-hull.zMax`. For the three stations the dock lies outside
 * its hull's box, so it is 0. The loop is bounded, so the function is total;
 * at the bound the distance stepped so far is the answer.
 */
function portCorridor(port: DockingPort): number {
  const depth = port.geometry.port.depth;
  const outer = -port.geometry.hull.zMin;
  const inner = -port.geometry.hull.zMax;
  const dock = port.layout.dockOffset;
  let start = dock;
  let steps = 0;
  while (steps < MAX_CORRIDOR_STEPS && start < outer && start > inner) {
    start += depth;
    steps += 1;
  }
  return start - dock;
}

/**
 * The launch pose (`DockEntity.launchShip:`, `:819-827`): the dock's
 * orientation times the station's, which is the port frame's quaternion at
 * this tick's station angle, turned a quarter about the launch vector when
 * the slot's aspect and the hull's differ (`slotTwistedForShip`; the sign as
 * in the player's launch, `launchOrientation` in `../flight/launch.ts`).
 */
function launchPose(port: DockingPort, box: ShipBox): Quat {
  const base = normalize(portQuaternion(port.layout, port.stationAngle));
  const twisted = slotTwistedForShip(port.geometry.port, {
    width: box.max.x - box.min.x,
    height: box.max.y - box.min.y,
  });
  return twisted
    ? normalize(mul(base, axisAngle(0, 0, 1, -Math.PI / 2)))
    : base;
}

/** A copy of `ai` paused while launching: no think and no wake until the launch end. */
function pausedAi(ai: AiComponent): AiComponent {
  return {
    aiKey: ai.aiKey,
    params: { ...ai.params },
    wakeTick: 0,
    nextThinkTick: MAX_AI_TICK,
  };
}

/**
 * Launch a ship from the main station's dock (`DockEntity.launchShip:`,
 * `DockEntity.m:804-856`, D-04).
 *
 * Refused, with nothing spawned and the station record unchanged: a `tick`
 * outside the uint32 tick domain (`malformed`), an init that is not a ship,
 * one whose AI is not priority-built (round-2 R2-H2: the launch end lives in
 * the AI's engine slots, so an inert ship or another module would never end
 * its launch), a kind with no usable compiled box (the slot's aspect rule
 * reads it), a kind whose launch speed is not positive (its launch would
 * never end), and every refusal of `spawnEntity`.
 *
 * The wait: while `dockingCorridorIsEmpty` is false (the launch block lies
 * ahead, or a body occupies the slot, which moves the block 2 s ahead),
 * nothing is spawned and the result is a wait whose `retryTick` is the
 * station's launch block, the tick from which Oolite's station would look at
 * its launch queue again.
 *
 * The launch: the ship appears at the dock's position, the slot's mouth, in
 * the launch pose, with the speed and the desired speed `0.5 x
 * maxFlightSpeed` and the same speed along the launch vector as its drift
 * velocity (Oolite's `launchVel`, braked by the ship's thrust as any drift
 * is), the station's roll and no pitch. Its AI is paused (`nextThinkTick` at
 * the uint32 bound, no wake) whatever the caller passed, and its launch end is
 * the first tick after `(port_corridor + 2 x port_depth) / launchSpeed`
 * seconds (`:847-849`; compared strictly, `ShipEntity.m:2356`, so through
 * `wakeTickAfter`), stored in the AI's engine-side timers, which plan 23-08
 * lets act before the start. The station moves its launch block 6 s ahead
 * (`:846`). The launch counts nothing: `World.station.launched` is Oolite's
 * `defenders_launched`, which the launch rules count when they queue a ship
 * (`./station-launch.ts`, plan 25-14). A launch draws from no stream. `stepWorld` flies the ship out
 * (`flyLaunching`) and ends the launch (`stepDepartures`).
 */
export function launchFromStation(
  world: World,
  port: DockingPort,
  player: LaunchPlayer,
  init: SpawnInit,
  tick: number,
): LaunchResult {
  if (!isTick(tick)) return refused("malformed");
  if (init.kind !== "ship") return refused("notShip");
  const ai = init.ai;
  if (ai === undefined || ai === null || !isPriorityBuilt(ai)) {
    return refused("notPriority");
  }
  const box = shipBoxOfKind(port, init.specKey);
  if (box === undefined) return refused("noBox");
  const launchSpeed = 0.5 * statsFor(port.flight, init.specKey).maxFlightSpeed;
  const delay =
    (portCorridor(port) + 2 * port.geometry.port.depth) / launchSpeed;
  if (!(launchSpeed > 0) || !Number.isFinite(delay)) {
    return refused("noSpeed");
  }
  if (!dockingCorridorIsEmpty(world, port, player, tick)) {
    return {
      kind: "wait",
      retryTick: world.station.launchBlockedUntil ?? tick,
    };
  }

  const frame = portFrame(port.layout, port.stationAngle);
  const spawned = spawnEntity(
    world,
    {
      ...init,
      position: frame.origin,
      orientation: launchPose(port, box),
      speed: launchSpeed,
      velocity: scale(frame.k, launchSpeed),
      ai: pausedAi(ai),
    },
    tick,
  );
  if (!spawned.ok) return refused(spawned.reason);
  const entity = spawned.entity;
  entity.nav.desiredSpeed = launchSpeed;
  entity.steer.flightRoll = port.layout.stationRollRadPerSec;
  entity.steer.flightPitch = 0;
  if (entity.ai !== null) {
    setLaunchEndTick(entity.ai, wakeTickAfter(tick, delay));
  }
  blockLaunches(world, tick, LAUNCH_DELAY_TICKS);
  return { kind: "launched", id: entity.id };
}

function refused(reason: LaunchRefusal): LaunchResult {
  return { kind: "refused", reason };
}

// ---------------------------------------------------------------------------
// The witchspace exit (plan 23-19, D-02)

/**
 * What an NPC's exit reads of the step beyond the station port: the system
 * layout (the station and buoys as blockers), the player (a blocker unless
 * docked, and the origin of Oolite's sorted order) and the NPC facts (the
 * masses, `massFor`; the pods' content and eject points of a dump).
 */
export interface ExitFacts {
  readonly layout: SystemLayout;
  readonly player: LaunchPlayer;
  readonly npc?: NpcStepFacts;
}

/** The exit facts of a step: copies of the player's position and mode. */
export function exitFactsOf(
  layout: SystemLayout,
  player: LaunchPlayer,
  npc: NpcStepFacts | undefined,
): ExitFacts {
  return {
    layout,
    player: { position: { ...player.position }, mode: player.mode },
    ...(npc === undefined ? {} : { npc }),
  };
}

/** `MAX_JUMP_RANGE` (7 LY), the clamp of `nearbyDestinationsWithinRange:` (`Universe.m:7590`). */
const MAX_JUMP_RANGE = 7;

/** `0.1f`, the float factor of `0.1f * fuel` (`ShipEntityAI.m:2408`). */
const FUEL_RANGE_FACTOR = Math.fround(0.1);

/**
 * The systems an NPC with `fuel` tenths can reach, as
 * `nearbyDestinationsWithinRange:0.1f * fuel` lists them (`Universe.m:7586-7609`):
 * the other systems within the range, clamped to 7 LY, ascending by id. The
 * range is Oolite's float product.
 */
function destinationsInRange(view: WorldView, fuel: number): readonly number[] {
  const range = Math.min(
    Math.max(Math.fround(FUEL_RANGE_FACTOR * fuel), 0),
    MAX_JUMP_RANGE,
  );
  return view.systemsInRange(range);
}

/**
 * The first ship-like body that blocks `self`'s jump
 * (`checkShipsInVicinityForWitchJumpExit`, `ShipEntity.m:12498-12536`), or
 * `NO_ENTITY`. A body blocks when `0.1 x mass > d2` and `d2 < SCANNER_MAX_RANGE2`
 * (`isWitchspaceBlocked`, `WITCH_BLOCK_K`), `d2` its squared distance from
 * `self`. Oolite walks `sortedEntities`, ascending squared distance from the
 * player with ties by ascending id (`precedesInSortedEntities`, plan 23-32),
 * over every ship but `self`: the main station (its compiled mass), each live
 * buoy (whole, or its hull once the subentity is gone), the player unless
 * docked (`:12525`), every live NPC ship (`massFor`) and every live pod, plate
 * and wreck (`debrisMassOf`, plan 24-03, D-06, D-06a: the loop is class-free,
 * so debris blocks as in the ship field; none without the debris content).
 */
function witchspaceBlocker(
  world: World,
  exit: ExitFacts,
  self: Entity,
): EntityId {
  const from = self.position;
  const origin = exit.player.position;
  let found: EntityId = NO_ENTITY;
  let foundOrder = Number.POSITIVE_INFINITY;
  const consider = (id: EntityId, position: Vec3, mass: number): void => {
    const delta = sub(position, from);
    if (!isWitchspaceBlocked(dot(delta, delta), mass, SCANNER_MAX_RANGE)) {
      return;
    }
    const fromPlayer = sub(position, origin);
    const order = dot(fromPlayer, fromPlayer);
    if (
      found === NO_ENTITY ||
      precedesInSortedEntities(order, id, foundOrder, found)
    ) {
      found = id;
      foundOrder = order;
    }
  };
  const layout = exit.layout;
  consider(MAIN_STATION_ID, layout.station.position, layout.stationMass);
  for (const key of BUOY_KEYS) {
    if (isBuoyDestroyed(world, key)) continue;
    const mass = isBuoySubentityAttached(world, key)
      ? NAV_BUOY_MASS
      : NAV_BUOY_HULL_MASS;
    consider(BUOY_IDS[key], buoyPosition(world, layout, key), mass);
  }
  // the player doesn't block if docked (`:12525`)
  if (!(exit.player.mode === "docked")) {
    consider(PLAYER_ID, exit.player.position, PLAYER_MASS_KG);
  }
  const debris = exit.npc?.debris;
  for (const ship of world.store.live) {
    if (ship.dead || ship.id === self.id) continue;
    if (ship.kind === "ship") {
      consider(ship.id, ship.position, massFor(exit.npc, ship.specKey));
    } else if (
      debris !== undefined &&
      (ship.kind === "cargo" || ship.kind === "wreckage")
    ) {
      const mass = debrisMassOf(ship, debris);
      if (mass !== undefined) consider(ship.id, ship.position, mass);
    }
  }
  return found;
}

/** The buoys' static ids. */
const BUOY_IDS: Readonly<Record<BuoyKey, EntityId>> = Object.freeze({
  witchpoint: WITCHPOINT_BUOY_ID,
  navBuoy: STATION_NAV_BUOY_ID,
});

/** The largest system id a destination may name (`OOJSShip.m:3064`). */
const MAX_SYSTEM_ID = 255;

/**
 * An NPC's jump out of the system (`ship.exitSystem(destination)`,
 * `OOJSShip.m:3049-3075`, into `performHyperSpaceExitReplace:toSystem:`,
 * `ShipEntityAI.m:2392-2459`; D-02: wherever its AI decides). The checks run
 * in the C's order, and every refusal returns false:
 *
 * 1. no hyperspace motor (`:2394-2397`, `WorldView.hyperspaceMotor`);
 * 2. already leaving (`:2398-2401`): a ship the stand-in has retired;
 * 3. no other system within `0.1 x fuel` LY (`:2407-2418`), with no event;
 * 4. a blocker (`witchspaceBlocker`, `:2420-2428`): `shipWitchspaceBlocked(a =
 *    blocker)` is posted to the ship itself, which plan 23-11 delivers inline
 *    to its running module (D-21), so its handler has run when this returns;
 *    the found target is written by that event's engine effect;
 * 5. a `destination` that is not in the list (`:2437-2448`).
 *
 * `destination` undefined or -1 picks one of the listed systems at random,
 * `ranrot_rand() % n` when there are several (`:2430-2436`), drawn as
 * `floor(u x n)` from the ship's own combat stream: Oolite's draw is its
 * global `ranrot`, and engine draws stay out of the "ai" stream so the AI's
 * draws stay one-to-one with the JS (FIDELITY "NPC witchspace exit (D-02)").
 * Any other value outside 0..255 is refused (the JS binding throws there,
 * `:3063-3066`).
 *
 * On success the fuel falls by `10 x distance` in Oolite's float arithmetic,
 * truncated into the integer tenths (`fuel -= 10 * dist`, `:2454`; the
 * over-range warning of `:2451-2453` refuses nothing), and the ship leaves
 * through `retireShip(id, "jumped")`: no `shipDestroyed`, no debris, no
 * credit, and with a `shipJumpedOut` sim event (D-12, `leaveByWitchspace`).
 * Its followers leave later, each with its own event, through `suckIn`. `view`
 * is the ship's own view (its motor, fuel and the system list); `tick` now.
 */
export function exitSystemFor(
  world: World,
  view: WorldView,
  exit: ExitFacts,
  id: EntityId,
  destination: number | undefined,
  tick: number,
): boolean {
  const entity = world.store.get(id);
  if (entity === undefined || entity.kind !== "ship") return false;
  if (!view.hyperspaceMotor(id)) return false;
  // already in a wormhole
  if (entity.dead) return false;
  const random = destination === undefined || destination === -1;
  if (
    !random &&
    !(
      Number.isInteger(destination) &&
      destination >= 0 &&
      destination <= MAX_SYSTEM_ID
    )
  ) {
    return false;
  }
  if (!isTick(tick)) return false;

  // get a list of destinations within range
  const destinations = destinationsInRange(view, entity.fuel);
  if (destinations.length === 0) return false;

  // check if we're clear of nearby masses
  const blocker = witchspaceBlocker(world, exit, entity);
  if (blocker !== NO_ENTITY) {
    postAiEvent(world, { to: id, name: "shipWitchspaceBlocked", a: blocker });
    return false;
  }

  let index = 0;
  if (random) {
    // select one at random (`ranrot_rand() % n_dests`, `:2432-2434`)
    if (destinations.length > 1) {
      const stream = createRngState(entity.rng.combat);
      index = Math.floor(rngNext(stream) * destinations.length);
      entity.rng.combat = stream.s;
    }
  } else {
    index = destinations.indexOf(destination);
    // no match found
    if (index < 0) return false;
  }
  const target = destinations[index];
  if (target === undefined) return false;

  // `fuel -= 10 * dist` (`:2454`): `dist` a float, the sum a float, stored
  // back into the uint16 tenths.
  const distance = view.distanceToSystem(target);
  const dist = Math.fround(distance);
  entity.fuel = Math.max(
    0,
    Math.trunc(Math.fround(entity.fuel - Math.fround(10 * dist))),
  );

  // create wormhole (`:2456-2458`, `initWormholeTo:fromShip:`,
  // `WormholeEntity.m:146-183`), with the ship's own mass already sucked in
  // (`suckInShip:`, `:286-287`): at its position, expiring after its mass
  // has shrunk away at 4000 kg/s, never after the far end opens.
  const now = tick / TICKS_PER_SECOND;
  const travel = Math.max(distance, MIN_WORMHOLE_DISTANCE) ** 2 * 3600;
  const expiry = Math.min(
    now +
      (WORMHOLE_BASE_MASS + massFor(exit.npc, entity.specKey)) /
        WORMHOLE_SHRINK_RATE,
    now + travel - 1,
  );
  const hole: HeldWormhole = {
    ref: id,
    destination: target,
    expiry,
    position: { ...entity.position },
  };
  // `enterWormhole:replacing:` (`ShipEntity.m:11735-11760`) wormholes the
  // escorts before the ship is sucked in when it has more than one; then
  // `notifyGroupOfWormhole` (`wormholeEntireGroup`, `ShipEntityAI.m:635-639`)
  // wormholes the group, and the escorts when there is exactly one (the escort
  // group is dropped after the first pass, `:628-631`).
  const escorts = escortIdsOf(world, id);
  if (escorts.length > 1) suggestWormhole(world, escorts, hole);
  leaveByWitchspace(world, entity, hole);
  suggestWormhole(world, groupMemberIdsOf(world, entity.groupId), hole);
  if (escorts.length === 1) suggestWormhole(world, escorts, hole);
  return true;
}

/** `witch_mass = 200000.0`, every wormhole's minimum mass (`WormholeEntity.m:166`). */
export const WORMHOLE_BASE_MASS = 200_000;

/** `WORMHOLE_SHRINK_RATE` (`WormholeEntity.h:34`), kg/s. */
export const WORMHOLE_SHRINK_RATE = 4000;

/** `distance = fmax(distance, 0.1)` (`WormholeEntity.m:165`), LY. */
const MIN_WORMHOLE_DISTANCE = 0.1;

/**
 * The first tick at which a wormhole expiring at `expiry` clock seconds has
 * collapsed (`now > expiry_time`, `WormholeEntity.m:254`, `:617`): the
 * smallest tick `T` with `T / 120 > expiry`, held to `MAX_AI_TICK`. The
 * held-wormhole marker is valid before it.
 */
function collapseTick(expiry: number): number {
  if (!(expiry < MAX_AI_TICK / TICKS_PER_SECOND)) return MAX_AI_TICK;
  let t = Math.max(0, Math.floor(expiry * TICKS_PER_SECOND));
  while (t > 0 && (t - 1) / TICKS_PER_SECOND > expiry) t -= 1;
  while (t / TICKS_PER_SECOND <= expiry) t += 1;
  return Math.min(t, MAX_AI_TICK);
}

/**
 * The wormhole's `collision_radius` at clock second `now`
 * (`0.5 x PI x witch_mass^(1/3)`, `WormholeEntity.m:169`, `:611`), a float:
 * its mass is what has not yet shrunk away by its expiry.
 */
function wormholeRadius(hole: HeldWormhole, now: number): number {
  const witchMass = Math.max(0, WORMHOLE_SHRINK_RATE * (hole.expiry - now));
  return Math.fround(0.5 * Math.PI * Math.pow(witchMass, 1 / 3));
}

/**
 * Wormhole each live ship of `ids` (`wormholeEscorts` and `wormholeGroup`,
 * `ShipEntityAI.m:607-633`, `:1422-1435`): `[ship addTarget:whole]`, then
 * `wormholeSuggested` with the wormhole.
 *
 * `addTarget:` makes the wormhole the ship's one primary target
 * (`ShipEntity.m:8658-8666`): the ship target is cleared with no
 * `noteLostTarget` (its defense targets and aggressor untouched), the tracking
 * curve restarts, and the held-wormhole marker takes the wormhole's collapse
 * tick (plan 23-08's `setWormholeTargetUntil`; round-3 R3-M4), so the
 * follower's own clear at `oolite-priorityai.js:5654` posts the target-less
 * `shipTargetLost` (plan 23-35). `addTarget:` also posts
 * `shipTargetAcquired(whole)` (`:8669-8670`); it is not posted here, because
 * no priority-AI handler and neither role AI in the reach listens for it.
 * The ship holds its copy of the wormhole in the engine side of its AI
 * (`setHeldWormhole`), where the world step checks its entry and collapse
 * and `WorldView.wormhole` reads it. Both writes are no-ops on a component
 * that is not priority-built. The ship that opened the wormhole has left
 * and is skipped (Oolite's own `wormholeSuggested` reaches a removed ship).
 */
function suggestWormhole(
  world: World,
  ids: readonly EntityId[],
  hole: HeldWormhole,
): void {
  for (const id of ids) {
    const ship = world.store.get(id);
    if (ship === undefined || ship.dead || ship.kind !== "ship") continue;
    ship.nav.targetId = NO_ENTITY;
    ship.steer.trackingCount = 0;
    const ai = ship.ai;
    if (ai !== null) {
      setWormholeTargetUntil(ai, collapseTick(hole.expiry));
      setHeldWormhole(ai, hole);
    }
    postAiEvent(world, { to: id, name: "wormholeSuggested", a: hole.ref });
  }
}

/**
 * `suckInShip:` (`WormholeEntity.m:239-308`) for `entity`, which reaches its
 * held wormhole at clock second `arrival` (`now` itself when it touches it):
 * first its own escorts when it has more than one (`enterWormhole:replacing:`,
 * `ShipEntity.m:11750-11753`), then the wormhole takes its mass
 * (`witch_mass += mass`, `expiry_time = now + witch_mass / 4000`,
 * `:286-287`, with `now` the arrival) and it leaves through
 * `retireShip(id, "jumped")`. Every other ship holding the wormhole has its
 * copy extended, and its marker when it holds one, so the shared wormhole
 * stays one wormhole. Its `shipWillEnterWormhole` (`:298`) goes to a ship
 * that has left and is not posted.
 */
function suckIn(
  world: World,
  exit: ExitFacts,
  entity: Entity,
  hole: HeldWormhole,
  now: number,
  arrival: number,
): void {
  const escorts = escortIdsOf(world, entity.id);
  if (escorts.length > 1) suggestWormhole(world, escorts, hole);
  const witchMass =
    WORMHOLE_SHRINK_RATE * (hole.expiry - now) +
    massFor(exit.npc, entity.specKey);
  const expiry = arrival + witchMass / WORMHOLE_SHRINK_RATE;
  leaveByWitchspace(world, entity, hole);
  for (const ship of world.store.live) {
    if (ship.dead || ship.ai === null) continue;
    const held = heldWormhole(ship.ai);
    if (held === null || held.ref !== hole.ref) continue;
    setHeldWormhole(ship.ai, { ...held, expiry });
    if (wormholeTargetUntil(ship.ai) !== 0) {
      setWormholeTargetUntil(ship.ai, collapseTick(expiry));
    }
  }
}

/** Whether `entity` touches `hole` at clock second `now`: the two spheres overlap. */
function touchesWormhole(
  entity: Entity,
  hole: HeldWormhole,
  now: number,
): boolean {
  const reach = entity.radius + wormholeRadius(hole, now);
  const delta = sub(entity.position, hole.position);
  return dot(delta, delta) < reach * reach;
}

/**
 * Enter the held wormhole from where the ship is (the native
 * `enterWormhole:`, `ShipEntity.m:11730-11760`, into `suckInShip:`,
 * `WormholeEntity.m:239-277`): refused once it has collapsed, or when the
 * ship cannot reach it before it collapses, flying the gap between the two
 * spheres at its top speed (times the injector factor when it can burn; at
 * least 0.1 m/s); otherwise the ship is sucked in at once. Oolite also caps
 * an escort's speed at its group leader's (`:265-272`); the leader that
 * opened the wormhole has left the world, so that cap is not applied (the
 * jump FIDELITY row). Nothing for a ship holding no wormhole, or a dead one.
 */
export function enterWormholeFor(
  world: World,
  exit: ExitFacts,
  id: EntityId,
  tick: number,
): void {
  const entity = world.store.get(id);
  if (entity === undefined || entity.dead || entity.kind !== "ship") return;
  const ai = entity.ai;
  if (ai === null || !isTick(tick)) return;
  const hole = heldWormhole(ai);
  if (hole === null) return;
  const now = tick / TICKS_PER_SECOND;
  if (now > hole.expiry) return;
  const delta = sub(hole.position, entity.position);
  const gap = Math.fround(
    Math.fround(Math.sqrt(dot(delta, delta))) -
      (entity.radius + wormholeRadius(hole, now)),
  );
  let arrival = now;
  if (gap > 0) {
    const factor = canBurn(entity) ? INJECTOR_SPEED_FACTOR : 1;
    let speed = Math.fround(
      statsFor(exit.npc?.flight, entity.specKey).maxFlightSpeed * factor,
    );
    if (speed <= 0) speed = Math.fround(0.1);
    arrival += gap / speed;
    if (arrival > hole.expiry) return;
  }
  suckIn(world, exit, entity, hole, now, arrival);
}

/**
 * The followers' wormholes of one tick (D-02): every live ship holding a
 * virtual wormhole forgets it once it has collapsed (`now > expiry`), and
 * otherwise is sucked in when it touches it (the collision of
 * `manageCollisions`, `ShipEntity.m:11010-11015`, into
 * `enterWormhole:replacing:NO`). Ascending id over a length snapshot; a
 * ship sucked in earlier in the pass extends the wormhole for later ones.
 */
function stepWormholes(world: World, exit: ExitFacts, tick: number): void {
  const now = tick / TICKS_PER_SECOND;
  const live = world.store.live;
  const n = live.length;
  for (let i = 0; i < n; i += 1) {
    const entity = live[i];
    if (entity === undefined || entity.dead || entity.kind !== "ship") continue;
    const ai = entity.ai;
    if (ai === null) continue;
    const hole = heldWormhole(ai);
    if (hole === null) continue;
    if (now > hole.expiry) {
      setHeldWormhole(ai, null);
      continue;
    }
    if (touchesWormhole(entity, hole, now)) {
      suckIn(world, exit, entity, hole, now, now);
    }
  }
}

/**
 * The ship `entity` leaves through `hole` (`suckInShip:`,
 * `WormholeEntity.m:293-299`): it retires as jumped, and a ship that did
 * retire queues its `shipJumpedOut` sim event (Phase 23 D-12) on
 * `World.jumpOuts` with a copy of its position and the wormhole's opener,
 * where Oolite adds the witchspace jump effect (`addWitchspaceJumpEffectForShip:`,
 * `:295`). The opener and each follower call it as they leave, so the events
 * keep the order of leaving. The rings and flash themselves are deferred
 * (FIDELITY "NPC jump effects (D-12)").
 */
function leaveByWitchspace(
  world: World,
  entity: Entity,
  hole: HeldWormhole,
): void {
  if (!retireShip(world, entity.id, "jumped")) return;
  world.jumpOuts.push({
    kind: "shipJumpedOut",
    id: entity.id,
    position: { ...entity.position },
    wormhole: hole.ref,
  });
}

/**
 * Move the queued `shipJumpedOut` events into `events`, in the order the
 * ships left, and empty the queue (`stepWorld`, `drainAiEventsNow`), so it is
 * empty at every tick boundary.
 */
export function flushJumpOuts(world: World, events: SimEvent[]): void {
  if (world.jumpOuts.length === 0) return;
  for (const event of world.jumpOuts) events.push(event);
  world.jumpOuts = [];
}
