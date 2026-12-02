// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The docking corridor (DOCK-01, DOCK-02, D-01, D-02, T-04-37, T-04-53).
 *
 * This module is the single producer of the port-frame ship geometry. It builds
 * the rotating frame, the eight rotated Cobra AABB corners, the projected
 * min/max box and the OBB centre/axes **once per tick**; the classifier and
 * plan 04-03's SAT both consume that one snapshot, so they cannot disagree on
 * the frame or the corner set.
 *
 * The classification order is Oolite's `DockEntity.m:691-773`:
 *
 * 1. past the 250 m tunnel end (`max.z < -depth`) -> outside;
 * 2. strictly in lane -> lane, and capture when `0.9*max.z + 0.1*min.z < 0`
 *    (this branch has **no** nose gate: Oolite returns YES at :715);
 * 3. the 1.5x safety footprint **and** `min.z < 0` -> straddle or band;
 * 4. everything else -> outside.
 *
 * Plan 04-02 Task 1 implements steps 1, 2 and 4; Task 2 fills step 3. Keeping
 * the order explicit, with the nose gate in step 3, is what keeps any
 * wings-across pose outside the station from being a straddle at any distance
 * (`T-04-53`). The launch pose itself is no longer wings-across: since quick
 * 261118-mb5 the ship leaves with Oolite's launch twist, wings along the slot,
 * and so departs in the lane.
 *
 * `shipIsInDockingCorridor` below is a second, wider question: Oolite's boolean
 * `-[DockEntity shipIsInDockingCorridor:]` (`DockEntity.m:604-774`) for any
 * ship box, which the collision stage asks before the narrow phase
 * (`CollisionRegion.m:327-340`, E-135). It differs from `classifyCorridor` in
 * the 1.5x footprint when the nose is not yet inside (`min.z >= 0`): the
 * classifier returns `outside` there, the boolean is YES (exempt).
 * `shipDockingCorridor` answers the same question with what the C does beside
 * it (plan 23-28): the band's scrape and auto-centring and whether
 * `pullInShipIfPermitted:` is reached. The player's side effects stay with
 * `stepDocking`; the collision stage runs them for NPC ships, pods and plates
 * (`../combat/collide.ts`). The docking-clearance message is the player's only.
 */

import { add, dot, rotate, scale, sub, vec } from "../math.js";
import type { Vec3 } from "../math.js";
import type { FlightState } from "../flight/state.js";
import type { SystemLayout } from "../world/layout.js";
import { DOCK_DIMENSION_MAX, DockGeometryError } from "./geometry.js";
import type { DockGeometry } from "./geometry.js";
import { portFrame } from "./port-frame.js";
import type { PortFrame } from "./port-frame.js";

/** Oolite's x1.25 expansion is bounded so a degenerate aperture cannot hang. */
export const MAX_APERTURE_EXPANSIONS = 64;

/** Oolite's safety band (`1.0 + 50.0/100.0`). */
export const SAFETY_FACTOR = 1.5;

/** Oolite's capture weight, `0.90 * max.z + 0.10 * min.z`. */
export const CAPTURE_MAX_WEIGHT = 0.9;
export const CAPTURE_MIN_WEIGHT = 0.1;

export type CorridorOutcome =
  "outside" | "lane" | "band" | "straddle" | "capture";

export interface CorridorClassification {
  readonly outcome: CorridorOutcome;
  readonly capture: boolean;
  /** Auto-centre shift along -i, in metres. */
  readonly deltaX: number;
  /** Auto-centre shift along -j, in metres. */
  readonly deltaY: number;
}

export interface ShipExtents {
  readonly width: number;
  readonly height: number;
}

export interface PortAxisBox {
  readonly min: Vec3;
  readonly max: Vec3;
}

/**
 * The part of a body's state the port-frame snapshot reads: its position and
 * orientation. A `FlightState` satisfies it, and so does an NPC's pose.
 */
export type DockShipPose = Pick<FlightState, "position" | "orientation">;

/**
 * The one per-tick port-frame snapshot. Every field is already expressed in the
 * port frame relative to `frame.origin`, except `corners`, which are the world
 * positions (so the renderer/debug path can inspect them without re-projecting).
 */
export interface DockSnapshot {
  readonly frame: PortFrame;
  readonly corners: readonly Vec3[];
  readonly box: PortAxisBox;
  /** The ship OBB centre, on i/j/k relative to the port origin. */
  readonly centre: Vec3;
  /** Ship local X/Y/Z rotated by the orientation, expressed on i/j/k. */
  readonly axes: readonly [Vec3, Vec3, Vec3];
}

function assertExtent(label: string, value: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    throw new DockGeometryError(
      `Wegolite: apertureHalfExtents requires a positive finite ${label} (${String(value)}).`,
    );
  }
  return value;
}

/**
 * Grow one aperture axis by Oolite's x1.25 rule until the ship fits within 90 %
 * of it.
 *
 * @throws {DockGeometryError} when the multiplication cannot make progress
 * (subnormals) or the 64-iteration cap is reached (`T-04-38`).
 */
function expandAperture(
  label: string,
  dimension: number,
  shipExtent: number,
): number {
  assertExtent(`${label} dimension`, dimension);
  assertExtent(`${label} ship extent`, shipExtent);

  let value = dimension;
  for (let iteration = 0; iteration < MAX_APERTURE_EXPANSIONS; iteration += 1) {
    if (!(shipExtent > value * 0.9)) return value;
    const next = value * 1.25;
    if (!Number.isFinite(next) || !(next > value)) {
      throw new DockGeometryError(
        `Wegolite: apertureHalfExtents made no progress on ${label} at ${String(value)}.`,
      );
    }
    value = next;
  }
  if (shipExtent > value * 0.9) {
    throw new DockGeometryError(
      `Wegolite: apertureHalfExtents did not converge for ${label} after ${String(MAX_APERTURE_EXPANSIONS)} iterations.`,
    );
  }
  return value;
}

/**
 * Oolite's one slot-orientation predicate: the port and the ship lie
 * differently when exactly one of them is taller than wide. Oolite evaluates
 * it at three sites (`src/Core/Entities/DockEntity.m` at 7437f22): `:565` and
 * `:635-637` decide which ship extent is compared with which aperture side
 * when docking, and `:824` rolls a launching ship 90 degrees about its launch
 * axis "to account for the slot being at 90 degrees to vertical". It reads each
 * station's own dock record (`port`), so it differs by kind: for the Cobra
 * (wider than tall) it is true for the Coriolis and Icosahedron slots (taller
 * than wide) and false for the Dodecahedron slot (wider than tall).
 */
export function slotTwistedForShip(
  port: { readonly width: number; readonly height: number },
  ship: ShipExtents,
): boolean {
  return port.width < port.height !== ship.width < ship.height;
}

/**
 * Oolite's `DockEntity.m:632-654` aperture derivation: compare the ship's bbox
 * to the dock mesh aperture, expand in x1.25 steps until it fits 90 %, then
 * halve. The rotation comparison is the authored one: a tall port and a wide
 * ship compare the ship's short axis against the port's narrow axis.
 */
export function apertureHalfExtents(
  port: { readonly width: number; readonly height: number },
  shipLocalExtents: ShipExtents,
): { readonly ww: number; readonly hh: number } {
  const rotationsMatch = !slotTwistedForShip(port, shipLocalExtents);

  const widthShipExtent = rotationsMatch
    ? shipLocalExtents.width
    : shipLocalExtents.height;
  const heightShipExtent = rotationsMatch
    ? shipLocalExtents.height
    : shipLocalExtents.width;

  const ww = expandAperture("ww", port.width, widthShipExtent);
  const hh = expandAperture("hh", port.height, heightShipExtent);
  return { ww: ww * 0.5, hh: hh * 0.5 };
}

function projectToPort(point: Vec3, frame: PortFrame): Vec3 {
  const relative = sub(point, frame.origin);
  return vec(
    dot(relative, frame.i),
    dot(relative, frame.j),
    dot(relative, frame.k),
  );
}

/** Express a world-space direction on the port axes (no origin subtraction). */
function directionToPort(direction: Vec3, frame: PortFrame): Vec3 {
  return vec(
    dot(direction, frame.i),
    dot(direction, frame.j),
    dot(direction, frame.k),
  );
}

function finiteVec(value: Vec3): boolean {
  return (
    Number.isFinite(value.x) &&
    Number.isFinite(value.y) &&
    Number.isFinite(value.z)
  );
}

/** Whether a snapshot's projected box is usable by the classifier. */
export function isFiniteBox(box: PortAxisBox): boolean {
  return finiteVec(box.min) && finiteVec(box.max);
}

/**
 * Build the port frame, the eight rotated corners, the projected box and the
 * OBB centre/axes for the current ship pose.
 *
 * Allocation bound: one frame, eight corners, one box and four vectors per
 * tick (O(8) corners). No zero-allocation claim is made.
 */
export function dockSnapshot(
  layout: SystemLayout,
  state: DockShipPose,
  geometry: DockGeometry,
  stationAngle: number,
): DockSnapshot {
  const frame = portFrame(layout, stationAngle);
  const { min, max } = geometry.ship;

  const corners: Vec3[] = [];
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;

  const xs = [min.x, max.x] as const;
  const ys = [min.y, max.y] as const;
  const zs = [min.z, max.z] as const;
  for (const x of xs) {
    for (const y of ys) {
      for (const z of zs) {
        const world = add(
          state.position,
          rotate(state.orientation, vec(x, y, z)),
        );
        corners.push(world);
        const projected = projectToPort(world, frame);
        minX = Math.min(minX, projected.x);
        minY = Math.min(minY, projected.y);
        minZ = Math.min(minZ, projected.z);
        maxX = Math.max(maxX, projected.x);
        maxY = Math.max(maxY, projected.y);
        maxZ = Math.max(maxZ, projected.z);
      }
    }
  }

  const localCentre = vec(
    (min.x + max.x) / 2,
    (min.y + max.y) / 2,
    (min.z + max.z) / 2,
  );
  const centreWorld = add(
    state.position,
    rotate(state.orientation, localCentre),
  );
  const centre = projectToPort(centreWorld, frame);

  const axes: [Vec3, Vec3, Vec3] = [
    directionToPort(rotate(state.orientation, vec(1, 0, 0)), frame),
    directionToPort(rotate(state.orientation, vec(0, 1, 0)), frame),
    directionToPort(rotate(state.orientation, vec(0, 0, 1)), frame),
  ];

  return {
    frame,
    corners,
    box: {
      min: vec(minX, minY, minZ),
      max: vec(maxX, maxY, maxZ),
    },
    centre,
    axes,
  };
}

function result(
  outcome: CorridorOutcome,
  capture = false,
  deltaX = 0,
  deltaY = 0,
): CorridorClassification {
  return { outcome, capture, deltaX, deltaY };
}

/** Oolite's weighted capture plane (`DockEntity.m:711`, `:766`). */
export function captureWeight(box: PortAxisBox): number {
  return CAPTURE_MAX_WEIGHT * box.max.z + CAPTURE_MIN_WEIGHT * box.min.z;
}

/**
 * The band's auto-centring shift on one port-frame box whose nose is inside
 * and which does not straddle (`DockEntity.m:733-757`): the proportion of the
 * ship inside, `-min.z / (max.z - min.z)`, times the box centre on each axis,
 * zero on an axis that is inside the lane, and zero for a value that is not
 * finite.
 */
function bandCorrection(
  box: PortAxisBox,
  ww: number,
  hh: number,
): { readonly deltaX: number; readonly deltaY: number } {
  const span = box.max.z - box.min.z;
  let deltaX = 0;
  let deltaY = 0;
  if (Number.isFinite(span) && span > 0) {
    const factor = -box.min.z / span;
    if (Number.isFinite(factor)) {
      deltaX = 0.5 * (box.max.x + box.min.x) * factor;
      deltaY = 0.5 * (box.max.y + box.min.y) * factor;

      // x is inside the lane: no correction.
      if (box.max.x < ww && box.min.x > -ww) deltaX = 0;
      // Symmetric y guard. Oolite's `DockEntity.m:752` uses `max.y > hh`,
      // which disables correction exactly when the ship protrudes above the
      // top edge; Wegolite deliberately mirrors the x guard instead. The
      // deviation is recorded in PROJECT.md's Key Decisions.
      if (box.max.y < hh && box.min.y > -hh) deltaY = 0;

      if (!Number.isFinite(deltaX)) deltaX = 0;
      if (!Number.isFinite(deltaY)) deltaY = 0;
    }
  }
  return { deltaX, deltaY };
}

/**
 * Classify one snapshot with Oolite's strict inequalities. No epsilon is used;
 * the classifier is pure and never mutates state.
 *
 * Task 1 implements the past-end reject, the lane branch and the outside
 * fallback. Task 2 fills the safety-band/straddle branch.
 */
export function classifyCorridor(
  snapshot: DockSnapshot,
  geometry: DockGeometry,
): CorridorClassification {
  const { box } = snapshot;
  if (!isFiniteBox(box)) return result("outside");

  const { ww, hh } = geometry.corridor;

  // 1. Past-end reject: the whole ship is beyond the 250 m tunnel.
  if (box.max.z < -geometry.port.depth) return result("outside");

  // 2. Strictly in lane (no nose gate — Oolite returns YES at :715).
  const inLane =
    box.max.x < ww && box.min.x > -ww && box.max.y < hh && box.min.y > -hh;
  if (inLane) {
    return captureWeight(box) < 0 ? result("capture", true) : result("lane");
  }

  // 3. The 1.5x safety footprint, gated by the nose being inside the station
  // (`DockEntity.m:727`). This gate is what keeps a wings-across pose outside
  // the station `outside` at any distance rather than a straddle (`T-04-53`).
  // The launch pose is wings-along (Oolite's launch twist), so a departure is
  // in the lane, not here.
  const inBand =
    box.min.x > -SAFETY_FACTOR * ww &&
    box.max.x < SAFETY_FACTOR * ww &&
    box.min.y > -SAFETY_FACTOR * hh &&
    box.max.y < SAFETY_FACTOR * hh;

  if (inBand && box.min.z < 0) {
    // Opposite edges outside the lane at once is the fatal straddle. It is
    // classification-only here; plan 04-03 owns the single bounce response.
    const straddles =
      (box.min.x < -ww && box.max.x > ww) ||
      (box.min.y < -hh && box.max.y > hh);
    if (straddles) return result("straddle");

    const { deltaX, deltaY } = bandCorrection(box, ww, hh);

    if (captureWeight(box) < 0) {
      return result("capture", true, deltaX, deltaY);
    }
    return result("band", false, deltaX, deltaY);
  }

  // 4. Everything else.
  return result("outside");
}

/**
 * What Oolite's corridor function does with one port-frame box
 * (`DockEntity.m:691-773`), the branch it leaves by:
 *
 * - `collider`: NO, the station collider decides (past the tunnel end, a
 *   straddle with the nose inside, outside the 1.5x footprint, a non-finite
 *   box);
 * - `lane`: YES in the lane (`:695-716`); `capture` when the weighted depth is
 *   below 0, where the C calls `pullInShipIfPermitted:` (`:711-713`);
 * - `launching`: YES for a launching ship outside the lane (`:718-720`),
 *   before the band and with none of its effects;
 * - `band`: YES in the 1.5x footprint (`:722-771`). With the nose inside
 *   (`scraped`), the C takes the scrape damage `5 x dt x flightSpeed` from the
 *   station and moves the ship back toward the port centre by `deltaX` along
 *   `i` and `deltaY` along `j` (`:733-764`, Wegolite's symmetric y guard);
 *   `capture` as in the lane (`:765-767`). With the nose outside it does
 *   neither and the deltas are 0.
 *
 * Main-station docks allow docking, so the launch-only dock's lane scrape
 * (`:696-709`, skipped for `STATUS_LAUNCHING`) never runs and is not ported.
 */
export type CorridorVisit =
  | { readonly kind: "collider" }
  | { readonly kind: "lane"; readonly capture: boolean }
  | { readonly kind: "launching" }
  | {
      readonly kind: "band";
      readonly scraped: boolean;
      readonly capture: boolean;
      readonly deltaX: number;
      readonly deltaY: number;
    };

const COLLIDER: { readonly kind: "collider" } = { kind: "collider" };
const LAUNCHING: { readonly kind: "launching" } = { kind: "launching" };

/**
 * Oolite's corridor function on one port-frame box, with the aperture already
 * grown and halved: which branch it leaves by and what it does there (see
 * `CorridorVisit`).
 *
 * The order and every strict inequality are the C's: past the tunnel end is NO
 * before anything else (so a launching ship past the end is not exempt); the
 * lane is YES at any z; a launching ship is YES; the 1.5x footprint is YES
 * unless the nose is inside (`min.z < 0`) and opposite edges are crossed;
 * everything else is NO. A non-finite box is NO. Pure and total.
 */
export function corridorVisit(
  box: PortAxisBox,
  depth: number,
  ww: number,
  hh: number,
  launching: boolean,
): CorridorVisit {
  if (!isFiniteBox(box)) return COLLIDER;

  if (box.max.z < -depth) return COLLIDER;

  const inLane =
    box.max.x < ww && box.min.x > -ww && box.max.y < hh && box.min.y > -hh;
  if (inLane) return { kind: "lane", capture: captureWeight(box) < 0 };

  if (launching) return LAUNCHING;

  const inFootprint =
    box.min.x > -SAFETY_FACTOR * ww &&
    box.max.x < SAFETY_FACTOR * ww &&
    box.min.y > -SAFETY_FACTOR * hh &&
    box.max.y < SAFETY_FACTOR * hh;
  if (!inFootprint) return COLLIDER;

  const capture = captureWeight(box) < 0;
  if (box.min.z < 0) {
    const straddles =
      (box.min.x < -ww && box.max.x > ww) ||
      (box.min.y < -hh && box.max.y > hh);
    if (straddles) return COLLIDER;
    const { deltaX, deltaY } = bandCorrection(box, ww, hh);
    return { kind: "band", scraped: true, capture, deltaX, deltaY };
  }
  return { kind: "band", scraped: false, capture, deltaX: 0, deltaY: 0 };
}

/**
 * Oolite's docking-corridor boolean on one port-frame box: true exactly when
 * `corridorVisit` leaves by a YES branch (the body is exempt from the station
 * collider).
 */
export function corridorExempt(
  box: PortAxisBox,
  depth: number,
  ww: number,
  hh: number,
  launching: boolean,
): boolean {
  return corridorVisit(box, depth, ww, hh, launching).kind !== "collider";
}

/**
 * The one conversion of an Oolite model-axis bounding box (an NPC's compiled
 * `boundingBox`, `DebrisHull.boundingBox`) to the dock geometry's frame, where
 * the nose points to -Z and the model's nose to +Z: z is negated
 * (`min.z' = -max.z`, `max.z' = -min.z`), x and y are unchanged. The Cobra's
 * own box (`oolite_cobra3.dat`) converts to the dock geometry's ship box.
 */
export function wegoliteShipBox(box: {
  readonly min: Vec3;
  readonly max: Vec3;
}): { readonly min: Vec3; readonly max: Vec3 } {
  return {
    min: vec(box.min.x, box.min.y, -box.max.z),
    max: vec(box.max.x, box.max.y, -box.min.z),
  };
}

function finiteQuat(value: DockShipPose["orientation"]): boolean {
  return (
    Number.isFinite(value.w) &&
    Number.isFinite(value.x) &&
    Number.isFinite(value.y) &&
    Number.isFinite(value.z)
  );
}

/** A ship box the aperture growth can take: finite, positive, bounded. */
function usableShipBox(box: {
  readonly min: Vec3;
  readonly max: Vec3;
}): boolean {
  if (!finiteVec(box.min) || !finiteVec(box.max)) return false;
  const extents = [
    box.max.x - box.min.x,
    box.max.y - box.min.y,
    box.max.z - box.min.z,
  ];
  return extents.every(
    (extent) =>
      Number.isFinite(extent) && extent > 0 && extent <= DOCK_DIMENSION_MAX,
  );
}

/**
 * `CorridorVisit` for one ship at one pose, with the band's centring as the
 * world-space `shift` to add to the ship's position (Oolite's
 * `pos -= delta.y * vj + delta.x * vi`, `DockEntity.m:759-763`).
 */
export type ShipCorridorVisit =
  | Exclude<CorridorVisit, { readonly kind: "band" }>
  | {
      readonly kind: "band";
      readonly scraped: boolean;
      readonly capture: boolean;
      readonly shift: Vec3;
    };

/**
 * Oolite's `-[DockEntity shipIsInDockingCorridor:]` for one ship at one pose:
 * is this ship in the docking corridor of this station, so that its contact
 * with the station is a docking and not a collision, and what does the C do to
 * it there (`ShipCorridorVisit`)? The caller applies the effects.
 *
 * `shipBox` is the ship's own bounding box in the dock geometry's frame (the
 * player's is `geometry.ship`; an NPC's compiled box goes through
 * `wegoliteShipBox`). The aperture is grown per ship from the station's own
 * port (`apertureHalfExtents`), so every station kind uses its own port.
 *
 * Total and side-effect free: a non-finite pose or box, or a box with a
 * non-positive or oversized extent, is `collider` (not exempt, no effect), and
 * the function never throws, so the collision stage can call it for any body.
 */
export function shipDockingCorridor(
  layout: SystemLayout,
  stationAngle: number,
  geometry: DockGeometry,
  pose: DockShipPose,
  shipBox: { readonly min: Vec3; readonly max: Vec3 },
  launching: boolean,
): ShipCorridorVisit {
  if (!Number.isFinite(stationAngle)) return COLLIDER;
  if (!finiteVec(pose.position) || !finiteQuat(pose.orientation)) {
    return COLLIDER;
  }
  if (!usableShipBox(shipBox)) return COLLIDER;

  let aperture: { readonly ww: number; readonly hh: number };
  try {
    aperture = apertureHalfExtents(geometry.port, {
      width: shipBox.max.x - shipBox.min.x,
      height: shipBox.max.y - shipBox.min.y,
    });
  } catch (error) {
    // The geometry is validated at its boundary, so the only way left to a
    // DockGeometryError here is a ship box too large for the port's growth
    // cap: such a ship fits no aperture and is not exempt.
    if (error instanceof DockGeometryError) return COLLIDER;
    throw error;
  }

  const snapshot = dockSnapshot(
    layout,
    pose,
    { ...geometry, ship: shipBox },
    stationAngle,
  );
  const visit = corridorVisit(
    snapshot.box,
    geometry.port.depth,
    aperture.ww,
    aperture.hh,
    launching,
  );
  if (visit.kind !== "band") return visit;
  const { frame } = snapshot;
  return {
    kind: "band",
    scraped: visit.scraped,
    capture: visit.capture,
    shift: add(scale(frame.i, -visit.deltaX), scale(frame.j, -visit.deltaY)),
  };
}

/**
 * Oolite's docking-corridor boolean for one ship at one pose: true exactly
 * when `shipDockingCorridor` leaves by a YES branch. Total and side-effect
 * free.
 */
export function shipIsInDockingCorridor(
  layout: SystemLayout,
  stationAngle: number,
  geometry: DockGeometry,
  pose: DockShipPose,
  shipBox: { readonly min: Vec3; readonly max: Vec3 },
  launching: boolean,
): boolean {
  return (
    shipDockingCorridor(
      layout,
      stationAngle,
      geometry,
      pose,
      shipBox,
      launching,
    ).kind !== "collider"
  );
}
