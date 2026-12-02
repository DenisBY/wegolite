// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The departure stand-in (WORLD-09, Phase 23 D-01): the docking half.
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
 *   (90 % inside, `DockEntity.m:766-768`) for a ship holding docking
 *   instructions, the ship leaves through `retireShip(world, id, "docked")`
 *   (`pullInShipIfPermitted:`, `enterDock:`, `DockEntity.m:776-783`,
 *   `ShipEntity.m:11706-11718`): no `shipDestroyed`, no debris, no credit.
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
  isPriorityBuilt,
  setDockInstruction,
  setWormholeTargetUntil,
  wormholeTargetUntil,
} from "../ai/priority/state.js";
import type { DockInstruction } from "../ai/priority/state.js";
import {
  apertureHalfExtents,
  classifyCorridor,
  dockSnapshot,
  slotTwistedForShip,
  wegoliteShipBox,
} from "../dock/corridor.js";
import { DOCK_DIMENSION_MAX, DockGeometryError } from "../dock/geometry.js";
import type { DockGeometry } from "../dock/geometry.js";
import { portFrame } from "../dock/port-frame.js";
import type { PortFrame } from "../dock/port-frame.js";
import { add, cross, dot, scale, sub, vec } from "../math.js";
import type { Vec3 } from "../math.js";
import { SCANNER_MAX_RANGE } from "../npc/constants.js";
import type { DockingSteer } from "../npc/dispatch.js";
import { statsFor } from "../npc/stats.js";
import type { NpcStepFacts } from "../npc/stats.js";
import type { DockingInstructions } from "./control.js";
import type { Entity } from "./entity.js";
import { MAIN_STATION_ID } from "./ids.js";
import type { EntityId } from "./ids.js";
import type { SystemLayout } from "./layout.js";
import { retireShip } from "./retire.js";
import type { World } from "./world.js";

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
  return { layout, geometry, stationAngle, hulls, flight: npc?.flight };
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
  const hull = port.hulls.get(entity.specKey);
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
 * The pull-in (`DockEntity.m:766-768`, `pullInShipIfPermitted:`, `:776-783`):
 * every live ship holding docking instructions whose pose is captured leaves
 * through `retireShip(world, id, "docked")`, in ascending id over a length
 * snapshot of the live list. The commit that follows emits its
 * `entityRemoved`.
 */
export function stepDepartures(
  world: World,
  port: DockingPort | undefined,
): void {
  if (port === undefined) return;
  const live = world.store.live;
  const n = live.length;
  for (let i = 0; i < n; i += 1) {
    const entity = live[i];
    if (entity === undefined || entity.dead || entity.kind !== "ship") continue;
    const ai = entity.ai;
    if (ai === null || dockInstruction(ai) === null) continue;
    if (isCaptured(port, entity)) retireShip(world, entity.id, "docked");
  }
}
