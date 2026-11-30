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
import { dot, length, scale, sub, vec } from "../../sim/math.js";
import type { Vec3 } from "../../sim/math.js";
import type { SystemLayout } from "../../sim/world/layout.js";
import type { Rgb } from "../lighting.js";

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
}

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
 * Oolite's glare alpha (`OOSunEntity.m:557-570`): the cubed ramp inside the
 * cone `atan(R / |viewpoint - sun|) x 3 + pi / 16`, times the distance factor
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

  // The shadows of the planet and the sunlit main station at the viewpoint
  // come first in Oolite (`PlayerEntity.m:2282-2295`); see the shadow section.

  const angularSize =
    Math.atan(radius / length(sub(viewpoint, sun))) * SUN_GLARE_MULT_FACTOR +
    SUN_GLARE_ADD_FACTOR;
  const ramp = cubedRamp(viewpoint, viewForward, sun, Math.cos(angularSize));
  if (ramp === 0) return 0;

  // The atmosphere fraction (`OOSunEntity.m:565`); see its section.

  const shipDistanceSquared = dot(
    sub(shipPosition, sun),
    sub(shipPosition, sun),
  );
  const distanceFactor = clamp01(
    (radius * radius * SUN_GLARE_DISTANCE_REFERENCE) / shipDistanceSquared,
  );
  return clamp01(ramp * distanceFactor * (1 - filter) * SUN_GLARE_ALPHA_FACTOR);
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
