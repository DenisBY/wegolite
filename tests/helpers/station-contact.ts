// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Where a body first touches the main station's octree (Phase 22.2).
 *
 * A station test that rams a ship, pod or plate into the hull needs a pose at
 * which the octrees meet. This scans the stage's own contact test
 * (`doOctreesCollide`, the station as the prime) along one direction from the
 * station's centre, so the pose is measured, never hard-coded.
 */

import type { HullTable } from "../../src/sim/combat/hit.js";
import { doOctreesCollide } from "../../src/sim/combat/collide.js";
import { portFrame } from "../../src/sim/dock/port-frame.js";
import { add, identity, scale } from "../../src/sim/math.js";
import type { Quat, Vec3 } from "../../src/sim/math.js";
import type { SystemLayout } from "../../src/sim/world/layout.js";
import { stationPose } from "../../src/sim/world/statics.js";

/**
 * A direction in the port plane, away from the dock axis: the station's hull
 * side, where no corridor lane reaches.
 */
export function sideDirection(
  layout: SystemLayout,
  stationAngle: number,
): Vec3 {
  return portFrame(layout, stationAngle).i;
}

/** A point `d` metres from the station's centre along `dir`. */
export function alongFromStation(
  layout: SystemLayout,
  dir: Vec3,
  d: number,
): Vec3 {
  return add(layout.station.position, scale(dir, d));
}

/**
 * The largest distance from the station's centre along `dir`, in 0.1 m steps,
 * at which a body of `specKey` at `orientation` (the identity by default)
 * touches the station's octree (the station as the prime, at `stationAngle`).
 */
export function firstContactDistance(
  layout: SystemLayout,
  hulls: HullTable,
  specKey: string,
  dir: Vec3,
  stationAngle: number,
  orientation: Quat = identity(),
): number {
  const stationHull = hulls.get(layout.stationKey);
  const bodyHull = hulls.get(specKey);
  if (stationHull === undefined || bodyHull === undefined) {
    throw new Error("firstContactDistance: a hull is missing from the table");
  }
  const pose = stationPose(layout, stationAngle);
  const start = stationHull.collisionRadius + bodyHull.collisionRadius;
  for (let d = start; d > 0; d -= 0.1) {
    const contact = doOctreesCollide(stationHull, pose, bodyHull, {
      position: alongFromStation(layout, dir, d),
      orientation,
    });
    if (contact !== null) return d;
  }
  throw new Error(`firstContactDistance: no contact of ${specKey} along dir`);
}
