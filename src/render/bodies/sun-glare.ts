// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Oolite's direct-vision sun glare (Phase 22.3, WORLD-28; FIDELITY E-245).
 *
 * Oolite lays a full-screen wash in the sun's disc colour over the frame when
 * the player looks toward the sun (`drawDirectVisionSunGlare`,
 * `OOSunEntity.m:550-582`), with a strength from
 * `lookingAtSunWithThresholdAngleCos` and `insideAtmosphereFraction`
 * (`PlayerEntity.m:2267-2351`). It draws it after the scene, under its
 * `OPENGL_STATE_OVERLAY` (`GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA`, depth test
 * and depth writes off, no face culling, `OOOpenGLStateManager.m:594-626`),
 * only while no GUI screen is up (`Universe.m:4655-4664`).
 *
 * `sunGlareAlpha` is the alpha as a pure function. `createSunGlareOverlay` is
 * the wash: one full-screen triangle in the scene, drawn last into the HDR
 * scene target, so Oolite's tone map applies to it once in Three's output
 * pass, as Oolite's final pass maps its HDR frame (rule P,
 * `src/render/exposure.ts`).
 */

import * as THREE from "three";
import {
  PLAYER_DIAL_MAX_ALTITUDE,
  dialAltitude,
} from "../../sim/combat/alert.js";
import { dot, length, scale, sub, vec } from "../../sim/math.js";
import type { Vec3 } from "../../sim/math.js";
import type { Body, SystemLayout } from "../../sim/world/layout.js";
import type { Rgb } from "../lighting.js";
import { ATMOSPHERE_DEPTH } from "./atmosphere.js";

/** `SUN_GLARE_MULT_FACTOR` (`OOSunEntity.h:41`): the cone's angular-size factor. */
export const SUN_GLARE_MULT_FACTOR = 3;

/** `SUN_GLARE_ADD_FACTOR` (`OOSunEntity.h:42`): the cone's added angle, pi / 16. */
export const SUN_GLARE_ADD_FACTOR = Math.PI / 16;

/** The alpha's final factor (`OOSunEntity.m:570`). */
export const SUN_GLARE_ALPHA_FACTOR = 0.0085;

/**
 * The distance factor's reference (`OOSunEntity.m:566-568`): "182: square of
 * ratio of radius to sun-witchpoint distance in default Lave". The factor is
 * `clamp01(R^2 x 182 / |ship - sun|^2)`, 1 within about 13.5 sun radii.
 */
export const SUN_GLARE_DISTANCE_REFERENCE = 182;

/**
 * The player's `sunGlareFilter`: Oolite's default `sun_glare_filter`
 * (`ShipEntity.m:485-486`), the float 0.9700000286102295, which no stock ship
 * in `shipdata.plist` overrides. Wegolite runs and tests the decimal 0.97.
 */
export const PLAYER_SUN_GLARE_FILTER = 0.97;

/**
 * The overlay's render order. Three draws the transparent objects after the
 * opaque ones, in `renderOrder` order, so the overlay is drawn after every
 * other object of the scene, as Oolite draws it after the scene. With an
 * alpha of at most 0.0085 the order would change a later layer by under 1 %.
 */
export const SUN_GLARE_RENDER_ORDER = Number.MAX_SAFE_INTEGER;

/** What the glare reads on one frame (one object, built once per frame). */
export interface SunGlareInput {
  /** The drawn camera's world position: Oolite's `viewpointPosition`. */
  readonly viewpoint: Vec3;
  /** The drawn camera's unit look direction, `rotate(q, (0, 0, -1))`. */
  readonly viewForward: Vec3;
  /** The ship position the camera pose was built from: Oolite's `position`. */
  readonly shipPosition: Vec3;
  readonly layout: SystemLayout;
  /** The ship's `sunGlareFilter`, in [0, 1]. */
  readonly filter: number;
  /**
   * The main station's box (x, y, z sizes in metres) for Oolite's inside-box
   * case: the dock geometry's station-local contact proxy, `undefined` while
   * the dock geometry is.
   */
  readonly stationBox: BoxSize | undefined;
}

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

const LIT: Occlusion = { shaded: false, value: 1.5 };

/** Oolite's ships shade with 10 % less than their radius (`CollisionRegion.m:392-394`). */
const SHIP_SHADOW_RADIUS_FACTOR = 0.9;

/**
 * The glare's viewpoint radius: `lookingAtSunWithThresholdAngleCos` tests a
 * 1 m point (`PlayerEntity.m:2288`).
 */
const GLARE_VIEWPOINT_RADIUS = 1;

/**
 * Oolite's mesosphere (`kMesosphere = 10 x ATMOSPHERE_DEPTH`,
 * `OOPlanetEntity.m:82`): 5000 m, where the atmosphere effects start.
 */
const MESOSPHERE_DEPTH = 10 * ATMOSPHERE_DEPTH;

/** Oolite's air-resistance threshold for being inside the atmosphere (`PlayerEntity.m:2346`). */
const INSIDE_ATMOSPHERE_AIR_RESISTANCE = 0.01;

/** Clamp to [0, 1]; NaN reads 0, so a non-finite intermediate gives no glare. */
function clamp01(value: number): number {
  if (!(value > 0)) return 0;
  if (value >= 1) return 1;
  return value;
}

function isFiniteVec(v: Vec3): boolean {
  return Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
}

/**
 * `vector_normal_or_zbasis` (`PlayerEntity.m:2299`): the unit vector, or +Z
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
 *   `minbb` still shades within its magnitude). Then the value is 0.1.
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
 * Pure (no Three, no layout type beyond the sun's position and radius): plan
 * 22.3-12 moves it unchanged into `src/render/shadow.ts` and builds the dust's
 * sunlit test on it, so the glare and the dust share one shadow geometry.
 */
export function shadowAtPointOcclusion(
  point: Vec3,
  pointRadius: number,
  occluder: OcclusionBody,
  sun: Body,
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

/** What `insideAtmosphereFraction` reads. */
export interface AtmosphereInput {
  readonly viewpoint: Vec3;
  readonly shipPosition: Vec3;
  readonly layout: SystemLayout;
}

/**
 * Oolite's `insideAtmosphereFraction` (`PlayerEntity.m:2342-2351`) from
 * geometry. Oolite takes it from the air resistance the main planet sets
 * while the camera is inside its mesosphere (`OOPlanetEntity.m:513-516, 568,
 * 586`; clamped to [0, 1], `Universe.m:9074-9077`): `clamp01(1 - ship
 * altitude / 5000)`, and 0 with the camera outside. Above 0.01 the fraction
 * is `1 - dialAltitude x 40000 / 5000`. Wegolite has no atmospheric flight
 * model (no air resistance), but every Oolite main planet has an atmosphere
 * (`OOPlanetEntity.m:79`; no stock `planetinfo.plist` entry sets
 * `has_atmosphere`), so the factor is ported from the geometry alone: 0.8 at
 * 1000 m above the surface, 0 from 4950 m up and 1 inside the planet.
 */
export function insideAtmosphereFraction(input: AtmosphereInput): number {
  const { viewpoint, shipPosition, layout } = input;
  const planet = layout.planet;
  const viewpointDistance = length(sub(viewpoint, planet.position));
  if (!(viewpointDistance < planet.radius + MESOSPHERE_DEPTH)) return 0;
  const shipAltitude =
    (length(sub(shipPosition, planet.position)) - planet.radius) /
    MESOSPHERE_DEPTH;
  const airResistance = clamp01(1 - shipAltitude);
  if (!(airResistance > INSIDE_ATMOSPHERE_AIR_RESISTANCE)) return 0;
  return (
    1 -
    (dialAltitude(shipPosition, layout) * PLAYER_DIAL_MAX_ALTITUDE) /
      MESOSPHERE_DEPTH
  );
}

/**
 * Whether the planet or the sunlit main station shades the viewpoint, read
 * as Oolite's glare reads it (`PlayerEntity.m:2282-2295`): `value < 1` for a
 * 1 m point. The station is Oolite's ship occluder (0.9 x its collision
 * radius, the inside-box case with `stationBox`), and it counts only while it
 * is itself sunlit against the planet (Oolite's sunlit pass,
 * `CollisionRegion.m:589-600`, the station's own position and collision
 * radius). Not ported (FIDELITY E-245, todo 2026-11-29-entity-shadows): the
 * shadows of other ships, buoys and debris, the station's shading by them
 * (`:606-613`), and Oolite's visibility filter on the station, which cannot
 * bind (the station shades the eye only within a few kilometres).
 */
function viewpointShaded(
  viewpoint: Vec3,
  layout: SystemLayout,
  stationBox: BoxSize | undefined,
): boolean {
  const planet: OcclusionBody = {
    position: layout.planet.position,
    radius: layout.planet.radius,
    isShip: false,
  };
  if (
    shadowAtPointOcclusion(
      viewpoint,
      GLARE_VIEWPOINT_RADIUS,
      planet,
      layout.sun,
    ).value < 1
  ) {
    return true;
  }
  const stationSunlit = !shadowAtPointOcclusion(
    layout.station.position,
    layout.station.radius,
    planet,
    layout.sun,
  ).shaded;
  if (!stationSunlit) return false;
  const station: OcclusionBody = {
    position: layout.station.position,
    radius: layout.station.radius,
    isShip: true,
    boundingBox: stationBox,
  };
  return (
    shadowAtPointOcclusion(
      viewpoint,
      GLARE_VIEWPOINT_RADIUS,
      station,
      layout.sun,
    ).value < 1
  );
}

/**
 * `lookingAtSunWithThresholdAngleCos:` without its shadow test
 * (`PlayerEntity.m:2298-2339`): the cubed ramp `(cos - t) / (1 - t)`, clamped
 * to [0, 1], when `t <= |cos| <= 1.1`, else 0. The cosine is
 * `-dot(u, viewForward)` with `u` the unit vector from the sun to the
 * viewpoint. Oolite's fore, aft, port and starboard cases each take the ship
 * axis of that view (`-dot(u, v_forward)`, `+dot(u, v_forward)`,
 * `+dot(u, v_right)`, `-dot(u, v_right)`); Wegolite's camera for each view is
 * the ship's orientation turned onto that axis (`computeViewCamera`,
 * `src/render/launch-camera.ts`), so the drawn camera's forward is exactly
 * the axis Oolite tests, and the dead view's aft view likewise.
 */
function cubedRamp(
  viewpoint: Vec3,
  viewForward: Vec3,
  sun: Vec3,
  threshold: number,
): number {
  const unitRelative = normalOrZBasis(sub(viewpoint, sun));
  const measuredCos = -dot(unitRelative, viewForward);
  const measuredCosAbs = Math.abs(measuredCos);
  if (!(threshold <= measuredCosAbs && measuredCosAbs <= 1.1)) return 0;
  const brightness = clamp01((measuredCos - threshold) / (1 - threshold));
  return brightness * brightness * brightness;
}

/**
 * Oolite's glare alpha (`OOSunEntity.m:557-570`): 0 while the planet or the
 * sunlit main station shades the viewpoint; otherwise the cubed ramp inside
 * the cone `atan(R / |viewpoint - sun|) x 3 + pi / 16`, times
 * `1 - insideAtmosphereFraction`, times the distance factor
 * `clamp01(R^2 x 182 / |ship - sun|^2)` of the ship (not the eye), times
 * `1 - filter`, times 0.0085. Any non-finite input gives 0, never NaN
 * (T-22.3-46).
 */
export function sunGlareAlpha(input: SunGlareInput): number {
  const { viewpoint, viewForward, shipPosition, layout, filter } = input;
  if (
    !isFiniteVec(viewpoint) ||
    !isFiniteVec(viewForward) ||
    !isFiniteVec(shipPosition)
  ) {
    return 0;
  }
  const sun = layout.sun.position;
  const radius = layout.sun.radius;

  // The shadows come first in Oolite (`PlayerEntity.m:2282-2295`).
  if (viewpointShaded(viewpoint, layout, input.stationBox)) return 0;

  const angularSize =
    Math.atan(radius / length(sub(viewpoint, sun))) * SUN_GLARE_MULT_FACTOR +
    SUN_GLARE_ADD_FACTOR;
  const ramp = cubedRamp(viewpoint, viewForward, sun, Math.cos(angularSize));
  if (ramp === 0) return 0;

  // `1 - insideAtmosphereFraction` (`OOSunEntity.m:565`).
  const atmosphereFactor =
    1 - insideAtmosphereFraction({ viewpoint, shipPosition, layout });

  const shipDistanceSquared = dot(
    sub(shipPosition, sun),
    sub(shipPosition, sun),
  );
  const distanceFactor = clamp01(
    (radius * radius * SUN_GLARE_DISTANCE_REFERENCE) / shipDistanceSquared,
  );
  return clamp01(
    ramp *
      atmosphereFactor *
      distanceFactor *
      (1 - filter) *
      SUN_GLARE_ALPHA_FACTOR,
  );
}

/** The full-screen wash: its mesh, its current alpha and its disposal. */
export interface SunGlareOverlay {
  readonly mesh: THREE.Mesh;
  /** Set the alpha the next drawn frame uses; a non-positive or non-finite one hides the mesh. */
  set(alpha: number): void;
  /** The current alpha, 0 while hidden. */
  readonly alpha: number;
  dispose(): void;
}

/**
 * The overlay's fragment: the disc colour times alpha in RGB with the alpha,
 * Oolite's `glColor4fv(discColor, alpha)` under `GL_SRC_ALPHA,
 * GL_ONE_MINUS_SRC_ALPHA` written premultiplied (rule P). The two output
 * chunks are no-ops on the HDR route, where the scene is drawn untone-mapped
 * into the half-float buffer and the output pass maps it; on the per-material
 * route they keep the material on the contract.
 */
const SUN_GLARE_FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uColour;
uniform float uAlpha;

void main() {
  gl_FragColor = vec4(uColour * uAlpha, uAlpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/**
 * The overlay's vertex shader: the positions are clip-space already, so no
 * camera matrix is applied and the aspect and the camera never matter.
 */
const SUN_GLARE_VERTEX_SHADER = /* glsl */ `
void main() {
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/**
 * Build the glare overlay in `discColour` (linear working-space HDR, the
 * sun's `sunDiscColour`, Lave's (80, 80, 80)).
 *
 * One triangle, (-1, -1), (3, -1), (-1, 3), covers clip space with one draw
 * call and one triangle (a quad would be two). The material is Oolite's
 * overlay state: `NormalBlending` with `premultipliedAlpha`, which r187's
 * `setBlending` maps to `gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA,
 * gl.ONE, gl.ONE_MINUS_SRC_ALPHA)` (`WebGLState.js:648-649`), so the
 * premultiplied colour x alpha reproduces `GL_SRC_ALPHA,
 * GL_ONE_MINUS_SRC_ALPHA`; depth test and depth writes off; both faces
 * (`CULL_FACE` false, `OOOpenGLStateManager.m:625`) in one draw:
 * `forceSinglePass` true, `ShaderMaterial`'s default in r187
 * (`ShaderMaterial.js:212`), set explicitly because a transparent
 * `DoubleSide` material with it false is drawn twice, back faces then front
 * faces (`WebGLRenderer.js:2178-2192`), two calls and two triangles a frame.
 * The mesh is hidden at alpha 0, so a frame without glare draws nothing.
 */
export function createSunGlareOverlay(discColour: Rgb): SunGlareOverlay {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3),
  );
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uColour: {
        value: new THREE.Vector3(discColour[0], discColour[1], discColour[2]),
      },
      uAlpha: { value: 0 },
    },
    vertexShader: SUN_GLARE_VERTEX_SHADER,
    fragmentShader: SUN_GLARE_FRAGMENT_SHADER,
    transparent: true,
    blending: THREE.NormalBlending,
    premultipliedAlpha: true,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    depthTest: false,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "sun-glare";
  mesh.frustumCulled = false;
  mesh.renderOrder = SUN_GLARE_RENDER_ORDER;
  mesh.visible = false;

  const alphaUniform = material.uniforms["uAlpha"];
  let alpha = 0;
  let disposed = false;

  return {
    mesh,
    set(next: number): void {
      if (!Number.isFinite(next) || next <= 0) {
        alpha = 0;
        mesh.visible = false;
        return;
      }
      alpha = Math.min(next, 1);
      if (alphaUniform !== undefined) alphaUniform.value = alpha;
      mesh.visible = true;
    },
    get alpha(): number {
      return alpha;
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      geometry.dispose();
      material.dispose();
    },
  };
}
