// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Oolite's sun-shadow geometry for a point, pure (Phase 22.3, WORLD-27,
 * WORLD-28; FIDELITY E-240, E-245).
 *
 * One shadow geometry serves two readers: the direct-vision sun glare
 * (`src/render/bodies/sun-glare.ts`, which reads the partial `value`) and the
 * dust's sunlit test (`playerSunlit`, which reads the binary `shaded`). Both
 * call `shadowAtPointOcclusion`, Oolite's `shadowAtPointOcclusionToValue`
 * (`CollisionRegion.m:387-494`), so there is one copy of it.
 *
 * Render only: nothing in `src/sim/` reads a shadow (no ship is lit or unlit
 * by it; FIDELITY E-237 and todo 2026-11-29-entity-shadows). A tripwire
 * (`tests/guards/entity-shadows-tripwire.test.ts`) fails when any module but
 * the render driver and the glare imports this one, so the helper cannot
 * quietly become ship shadowing before that todo is planned.
 *
 * No Three, no DOM.
 */

import { dot, length, scale, sub, vec } from "../sim/math.js";
import type { Vec3 } from "../sim/math.js";

/**
 * `MINIMUM_SHADOWING_ENTITY_RADIUS` (`CollisionRegion.h:33`): a ship shades
 * only with a collision radius of at least 75 m (`CollisionRegion.m:540`,
 * `collision_radius >= MINIMUM_SHADOWING_ENTITY_RADIUS`).
 */
export const MINIMUM_SHADOWING_ENTITY_RADIUS = 75;

/**
 * The most body occluders the dust's sunlit test takes per frame: the world
 * view's body cap. When more qualify the caller keeps the nearest to the
 * camera (FIDELITY E-240; Oolite has no cap).
 */
export const MAX_SHADOW_OCCLUDERS = 256;

/** A bounding box's sizes along its three axes, in metres. */
export interface BoxSize {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/**
 * A sphere that can shade a point from the sun, as Oolite's
 * `shadowAtPointOcclusionToValue` reads it: a ship (`isShip`) shades with 0.9
 * of its radius and may carry its bounding box for the inside-box case; a
 * planet shades with its whole radius.
 */
export interface OcclusionBody {
  readonly position: Vec3;
  readonly radius: number;
  readonly isShip: boolean;
  readonly boundingBox?: BoxSize | undefined;
}

/**
 * Oolite's two results: the BOOL return (`shaded`) and `*outValue` (`value`),
 * 1.5 for "fully lit", 1 at the edge of the shadow and below 1 in it.
 */
export interface Occlusion {
  readonly shaded: boolean;
  readonly value: number;
}

/** The sun as the shadow test reads it: its centre and its radius. */
export interface ShadowSun {
  readonly position: Vec3;
  /** Oolite's `collision_radius` of the sun (`OOSunEntity.m:129, 671`). */
  readonly radius: number;
}

/**
 * An occluder of the dust's sunlit test: an `OcclusionBody` with its own
 * sunlit state, because Oolite lists only occluders that are themselves
 * sunlit (`CollisionRegion.m:529-541`).
 */
export interface ShadowOccluder extends OcclusionBody {
  readonly sunlit: boolean;
}

const LIT: Occlusion = { shaded: false, value: 1.5 };

/** Oolite's ships shade with 10 % less than their radius (`CollisionRegion.m:392-394`). */
const SHIP_SHADOW_RADIUS_FACTOR = 0.9;

function isFiniteVec(v: Vec3): boolean {
  return Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
}

/**
 * `vector_normal_or_zbasis` (`CollisionRegion.m:479`): the unit vector, or +Z
 * for a zero vector.
 */
function normalOrZBasis(v: Vec3): Vec3 {
  const magnitude = length(v);
  return magnitude > 0 ? scale(v, 1 / magnitude) : vec(0, 0, 1);
}

/** `vector_normal_or_xbasis`: the unit vector, or +X for a zero vector. */
function normalOrXBasis(v: Vec3): Vec3 {
  const magnitude = length(v);
  return magnitude > 0 ? scale(v, 1 / magnitude) : vec(1, 0, 0);
}

function distanceSquared(a: Vec3, b: Vec3): number {
  const d = sub(a, b);
  return dot(d, d);
}

/**
 * Oolite's `shadowAtPointOcclusionToValue` (`CollisionRegion.m:387-494`),
 * line by line: whether `occluder` shades a sphere of `pointRadius` at
 * `point` from `sun`, with Oolite's BOOL return as `shaded` and its
 * `*outValue` as `value`.
 *
 * - The value starts at 1.5 (lit). A ship shades with 0.9 of its radius, a
 *   planet with its whole radius; a smaller occluder cannot shade a bigger
 *   point.
 * - An occluder farther from the sun than the point shades it only from
 *   inside: a ship whose 0.9 radius holds the point and whose bounding box's
 *   shortest side, less the point radius (`minbb`), satisfies Oolite's
 *   squared test `d2 < minbb x minbb` (`:415, 428, 445`; so a negative
 *   `minbb` still shades within its magnitude). Then the value is 0.1. An
 *   occluder with no box takes no such exception.
 * - Where the sun's disc, projected to the occluder's distance, is wider
 *   than the occluder, nothing is shaded.
 * - Otherwise `theta_diff` is the occluder's angular radius (a right angle
 *   from inside it) less the sun's, `phi` the angle between the two centres
 *   from the point, the value `phi / theta_diff`, and the point is shaded
 *   unless `phi > theta_diff` (`:464-493`).
 *
 * The dot product before the arccosine is clamped to [-1, 1]: on the exact
 * sun-occluder line Oolite's float dot can round above 1 and give a NaN
 * `phi`, which its BOOL still reads as shaded (`!(NaN > theta_diff)`) and its
 * value as NaN, so the glare (`value < 1`) is drawn there in Oolite. With the
 * clamp the value is 0 and the glare is not drawn on that line; the binary
 * result is Oolite's (`:484`, FIDELITY E-245). A non-finite input returns
 * Oolite's lit default, so a NaN never makes a shadow.
 *
 * Moved unchanged from plan 22.3-16's glare module by plan 22.3-12, so the
 * glare and the dust share one shadow geometry.
 */
export function shadowAtPointOcclusion(
  point: Vec3,
  pointRadius: number,
  occluder: OcclusionBody,
  sun: ShadowSun,
): Occlusion {
  if (
    !isFiniteVec(point) ||
    !Number.isFinite(pointRadius) ||
    !isFiniteVec(occluder.position) ||
    !Number.isFinite(occluder.radius) ||
    !isFiniteVec(sun.position) ||
    !Number.isFinite(sun.radius)
  ) {
    return LIT;
  }
  const cr = occluder.isShip
    ? occluder.radius * SHIP_SHADOW_RADIUS_FACTOR
    : occluder.radius;
  if (cr < pointRadius) return LIT;

  const d2Sun = distanceSquared(point, sun.position);
  const d2OccluderSun = distanceSquared(occluder.position, sun.position);
  const d2Occluder = distanceSquared(point, occluder.position);

  if (d2OccluderSun > d2Sun) {
    // Nearer the sun than the occluder: shaded only from inside a ship.
    const box = occluder.boundingBox;
    if (d2Occluder < cr * cr && occluder.isShip && box !== undefined) {
      const minbb = Math.min(box.x, box.y, box.z) - pointRadius;
      if (d2Occluder < minbb * minbb) return { shaded: true, value: 0.1 };
    }
    return LIT;
  }

  // The solar disc projected to the occluder's distance.
  const projectedSunSquared = (sun.radius * sun.radius * d2Occluder) / d2Sun;
  if (cr * cr < projectedSunSquared) return LIT;

  const dOccluder = Math.sqrt(d2Occluder);
  const occluderTerm = Math.asin(dOccluder < cr ? 1 : cr / dOccluder);
  const sunTerm = Math.asin(sun.radius / Math.sqrt(d2Sun));
  const thetaDiff = occluderTerm - sunTerm;

  const towardSun = normalOrZBasis(sub(sun.position, point));
  const towardOccluder = normalOrXBasis(sub(occluder.position, point));
  const cosine = Math.min(1, Math.max(-1, dot(towardSun, towardOccluder)));
  const phi = Math.acos(cosine);
  return { shaded: !(phi > thetaDiff), value: phi / thetaDiff };
}

/** Whether an occluder enters Oolite's lists (`CollisionRegion.m:529-541`). */
function listed(occluder: ShadowOccluder): boolean {
  if (!occluder.sunlit) return false;
  return !occluder.isShip || occluder.radius >= MINIMUM_SHADOWING_ENTITY_RADIUS;
}

/**
 * Whether the viewer is sunlit: Oolite's `isSunlit` test of an entity
 * (`CollisionRegion.m:586-610`) with its two list filters, for the dust's
 * draw colour (`DustEntity.m:304-307`).
 *
 * The answer is binary, and the occluders' own sunlit state is one level
 * deep. The loop reads `shadowAtPointOcclusion(...).shaded` for each listed
 * occluder, planets (`isShip` false) first and then ships, as Oolite tests
 * its `planets` list before its `ships` list; the primitive's partial `value`
 * serves the glare, not this test. An occluder is listed only while its own
 * `sunlit` is true, and a ship only at `MINIMUM_SHADOWING_ENTITY_RADIUS` or
 * more (`:529-541`). Each occluder's `sunlit` is the caller's one-level
 * approximation of Oolite's region-pass state (tested against the planet
 * alone), where Oolite's own flag also carries the shading by other ships
 * from its previous pass and its visibility filter (FIDELITY E-240).
 *
 * `viewer.radius` is the player's collision radius, as the player is an
 * entity in Oolite's loop; the 1 m viewpoint of
 * `lookingAtSunWithThresholdAngleCos` is the glare's different test. Any
 * non-finite input reads sunlit, Oolite's default.
 */
export function playerSunlit(
  viewer: { readonly position: Vec3; readonly radius: number },
  sun: ShadowSun,
  occluders: readonly ShadowOccluder[],
): boolean {
  for (const planetsFirst of [true, false]) {
    for (const occluder of occluders) {
      if (occluder.isShip === planetsFirst || !listed(occluder)) continue;
      if (
        shadowAtPointOcclusion(viewer.position, viewer.radius, occluder, sun)
          .shaded
      ) {
        return false;
      }
    }
  }
  return true;
}
