// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Oolite's `flasher` subentities: the model, the wave, the colour cycle and
 * the one reader every flashing body shares (the buoys, and from plan 22.3-06
 * the three main stations).
 *
 * The content build resolves each ship's flashers from `shipdata.plist` into
 * the GLB scene `extras` (`flasherLights` in
 * `tools/oolite-ingest/convert/glb.ts`), one list per ship key under
 * `extras.oolite.flashers`. `GLTFLoader` puts a scene's extras on
 * `gltf.scene.userData`, which is where the reader looks.
 *
 * Colour contract: a light's `colors` are Oolite's raw colour components, the
 * HSB value with the saturation scaled by 0.75 that `flasherLights` builds
 * (`glb.ts`, after `setUpColors`). They are drawn as they are, in the working
 * space, through the tone map (plan 22.3-06); no reader converts them a
 * second time.
 *
 * The extras are data fetched at runtime, so the reader is a boundary: it
 * checks every field and caps the list at `MAX_FLASHERS`, failing by name, so
 * a corrupted asset can neither reach the renderer nor size a buffer.
 */

import * as THREE from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { MAX_FLASHERS } from "../../content/flasher-limit.js";

/** One flasher as the build wrote it (see `FlasherLight` in the ingest tool). */
export interface FlasherLight {
  /** glTF coordinates: Oolite's position with Z negated. */
  readonly position: readonly [number, number, number];
  /** Oolite's `size`: the billboard spans twice this on each axis. */
  readonly size: number;
  /** Oolite's `frequency` as authored; the wave runs at twice this. */
  readonly frequency: number;
  readonly phase: number;
  readonly brightFraction: number;
  /** Oolite's raw colour components, one entry per colour of the cycle. */
  readonly colors: readonly (readonly [number, number, number])[];
}

/**
 * The list cap, shared with the content build (`src/content/flasher-limit.ts`).
 */
export { MAX_FLASHERS };

/**
 * Oolite's flasher brightness for one moment (`OOFlasherEntity.m` `update:`).
 *
 *   wave = sin(2 * frequency * pi * (time + phase))
 *
 * mapped so the light rests at `brightFraction` and swings to 1 and to 0. A
 * zero frequency is a steady light at full brightness.
 */
export function flasherBrightness(
  light: Pick<FlasherLight, "frequency" | "phase" | "brightFraction">,
  elapsedSeconds: number,
): number {
  if (light.frequency === 0) return 1;
  const wave = Math.sin(
    2 * light.frequency * Math.PI * (elapsedSeconds + light.phase),
  );
  const fraction = light.brightFraction;
  const threshold = Math.cos(fraction * Math.PI);
  if (wave > threshold) {
    return fraction + ((1 - fraction) / (1 - threshold)) * (wave - threshold);
  }
  if (wave < threshold) {
    return fraction + (fraction / (threshold + 1)) * (wave - threshold);
  }
  return fraction;
}

/**
 * Which colour of the cycle a flasher shows.
 *
 * Oolite steps to the next colour when the wave turns upward below zero, that
 * is at its minimum: once per period, at three quarters of the way through.
 * Oolite keeps a running state for that step; here it is computed from the
 * time alone, so a paused, reloaded or replayed scene shows the same light.
 */
export function flasherColourIndex(
  light: Pick<FlasherLight, "frequency" | "phase">,
  elapsedSeconds: number,
  count: number,
): number {
  if (count <= 1 || light.frequency === 0) return 0;
  // The wave's argument in half-turns; one period is 2, the minimum is at 1.5.
  const halfTurns = 2 * light.frequency * (elapsedSeconds + light.phase);
  const periods = Math.floor((halfTurns + 0.5) / 2);
  return ((periods % count) + count) % count;
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isTriple(value: unknown): value is readonly [number, number, number] {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every((item) => typeof item === "number" && Number.isFinite(item))
  );
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** The `oolite.flashers` map of a loaded model's scene extras, if any. */
function flasherMap(gltf: GLTF): Readonly<Record<string, unknown>> | null {
  const userData: unknown = gltf.scene.userData;
  if (!isRecord(userData)) return null;
  const oolite = userData["oolite"];
  if (!isRecord(oolite)) return null;
  const flashers = oolite["flashers"];
  return isRecord(flashers) ? flashers : null;
}

/**
 * Whether the model's scene extras carry a flasher list for `key`, whatever
 * its contents. A model built before its flashers were compiled has none (its
 * hull can still be drawn); a list that is present but malformed is refused by
 * `readFlasherList`.
 */
export function hasFlasherList(gltf: GLTF, key: string): boolean {
  const map = flasherMap(gltf);
  return map !== null && map[key] !== undefined;
}

function parseLight(
  item: unknown,
  index: number,
  key: string,
  label: string,
): FlasherLight {
  const record = isRecord(item) ? item : {};
  const { position, size, frequency, phase, brightFraction, colors } = record;
  if (
    !isTriple(position) ||
    !isFiniteNumber(size) ||
    size <= 0 ||
    !isFiniteNumber(frequency) ||
    !isFiniteNumber(phase) ||
    !isFiniteNumber(brightFraction) ||
    brightFraction <= 0 ||
    brightFraction >= 1 ||
    !Array.isArray(colors) ||
    colors.length === 0 ||
    !colors.every(isTriple)
  ) {
    throw new Error(
      `Wegolite: flasher ${String(index)} of "${key}" in the ${label} is malformed.`,
    );
  }
  return { position, size, frequency, phase, brightFraction, colors };
}

/**
 * Read the flashers filed under `key` from a loaded model's scene extras.
 *
 * `label` names the model in the messages ("buoy model", "coriolis station
 * model").
 *
 * @throws {Error} when the list is missing or empty, holds more than
 *   `MAX_FLASHERS` lights, or has a malformed light (a non-finite triple, a
 *   non-positive size, a bright fraction outside (0, 1), an empty or malformed
 *   colour list): a body is drawn from its own record or not at all.
 */
export function readFlasherList(
  gltf: GLTF,
  key: string,
  label: string,
): FlasherLight[] {
  const list = flasherMap(gltf)?.[key];
  if (!Array.isArray(list) || list.length === 0) {
    throw new Error(
      `Wegolite: the ${label} carries no flasher lights for "${key}".`,
    );
  }
  if (list.length > MAX_FLASHERS) {
    throw new Error(
      `Wegolite: the ${label} carries ${String(list.length)} flasher lights for "${key}", more than ${String(MAX_FLASHERS)}.`,
    );
  }
  return list.map((item: unknown, index) =>
    parseLight(item, index, key, label),
  );
}

/**
 * How far each flasher quad is drawn towards the viewer, as a fraction of its
 * size: Oolite's `viewOffset = _diameter * 0.5f` (`OOLightParticleEntity.m`
 * `drawImmediate:translucent:`), so a light on the hull does not clip into it.
 */
export const FLASHER_VIEW_OFFSET_FACTOR = 0.5;

/** Oolite's `NO_DRAW_DISTANCE_FACTOR` (`Entity.h`). */
const NO_DRAW_DISTANCE_FACTOR = 1024;
/** Oolite's `PARTICLE_DISTANCE_SCALE_HIGH`, the full-detail scale (`Entity.h`). */
const PARTICLE_DISTANCE_SCALE_HIGH = 36;

/**
 * Oolite's distance fade of a light particle (`OOLightParticleEntity.m`): the
 * alpha is multiplied by `1 - d^2 / no_draw_distance`, with
 * `no_draw_distance = pow(size / 2, sqrt 2) x 1024^2 x 36` and `d^2` the
 * squared distance from the camera to the light's owner. Clamped to [0, 1]; 0
 * at and past the no-draw distance (about 19.17 km for size 10), where Oolite
 * draws nothing.
 */
export function flasherDistanceFade(
  size: number,
  distanceSquared: number,
): number {
  const noDrawDistance =
    Math.pow(size / 2, Math.SQRT2) *
    NO_DRAW_DISTANCE_FACTOR *
    NO_DRAW_DISTANCE_FACTOR *
    PARTICLE_DISTANCE_SCALE_HIGH;
  const fade = 1 - distanceSquared / noDrawDistance;
  if (!(fade > 0)) return 0;
  return fade >= 1 ? 1 : fade;
}

/** A GLSL float literal: always with a decimal point. */
function glslFloat(value: number): string {
  return Number.isInteger(value) ? value.toFixed(1) : String(value);
}

/**
 * The flasher quad's vertex shader: `aOffset` is the light's centre in the
 * mesh's frame (a body's frame for a batch, the camera-relative world for the
 * NPC layer), drawn as a camera-facing billboard of half-extent `aSize`, moved
 * Oolite's view offset towards the viewer. Shared by `createFlasherBatch` and
 * `createNpcFlashers` (`npc-flashers.ts`).
 */
export const FLASHER_VERTEX_SHADER = /* glsl */ `
#define FLASHER_VIEW_OFFSET_FACTOR ${glslFloat(FLASHER_VIEW_OFFSET_FACTOR)}
#include <common>
#include <logdepthbuf_pars_vertex>

attribute vec3 aOffset;
attribute float aSize;
attribute vec3 aTint;

varying vec2 vQuad;
varying vec3 vTint;

void main() {
  // The light's centre in view space; the camera looks along -z.
  vec4 centre = modelViewMatrix * vec4(aOffset, 1.0);
  // Oolite draws the quad size x 0.5 towards the viewer along the view axis.
  centre.z += aSize * FLASHER_VIEW_OFFSET_FACTOR;
  // A billboard facing the camera; the unit quad's corners are at +-1, so the
  // half-extent is aSize, Oolite's quad from -size to +size.
  centre.xy += position.xy * aSize;
  vQuad = position.xy;
  vTint = aTint;
  gl_Position = projectionMatrix * centre;

  #include <logdepthbuf_vertex>
}
`;

/**
 * The flasher quad's fragment shader: the buoy blob's falloff times the tint,
 * alpha 1 under additive blending, through both output chunks (rule P of
 * `exposure.ts`). Shared like `FLASHER_VERTEX_SHADER`.
 */
export const FLASHER_FRAGMENT_SHADER = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>

varying vec2 vQuad;
varying vec3 vTint;

void main() {
  // The buoy blob's falloff, (1 - r)^2, computed analytically.
  float edge = max(0.0, 1.0 - length(vQuad));
  float falloff = edge * edge;
  // Alpha 1 under additive blending: the light's value reaches the tone map
  // unchanged.
  gl_FragColor = vec4(vTint * falloff, 1.0);

  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <logdepthbuf_fragment>
}
`;

/** One body's flashers, drawn in one call. */
export interface FlasherBatch {
  /**
   * One `THREE.Mesh` over an `InstancedBufferGeometry`, never an
   * `InstancedMesh`: an `InstancedMesh` is culled by its own sphere, computed
   * from its identity instance matrices, which would drop the outer lights
   * whenever the body's centre leaves the view (`Frustum.intersectsObject`).
   */
  readonly mesh: THREE.Mesh<
    THREE.InstancedBufferGeometry,
    THREE.ShaderMaterial
  >;
  /** The number of lights drawn (the geometry's `instanceCount`). */
  readonly count: number;
  /**
   * Write each light's tint for this moment: Oolite's colour of the cycle
   * times its brightness, times the distance fade. Non-finite inputs count as
   * 0; an unchanged time and distance writes nothing. Hides the mesh when
   * every fade is 0.
   */
  update(elapsedSeconds: number, cameraDistanceSquared: number): void;
  /** Free the geometry and the material. */
  dispose(): void;
}

/**
 * Build the instanced flasher batch of one body: one draw for all its lights
 * (Phase 22.3, WORLD-26).
 *
 * Each light is a camera-facing quad placed at its position in the parent's
 * frame, so the batch rolls with the model it is added to. The tint is Oolite's
 * raw colour component times brightness times fade, in the working space with
 * no sRGB step; the material is tone-mapped (both chunks) with alpha 1 under
 * additive blending, Oolite's `GL_SRC_ALPHA, GL_ONE`.
 *
 * @param lights a list `readFlasherList` has validated (at most `MAX_FLASHERS`).
 * @param label the mesh's name.
 */
export function createFlasherBatch(
  lights: readonly FlasherLight[],
  label: string,
): FlasherBatch {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(
      [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0],
      3,
    ),
  );
  geometry.setIndex([0, 1, 2, 0, 2, 3]);

  const offsets = new Float32Array(lights.length * 3);
  const sizes = new Float32Array(lights.length);
  let radius = 0;
  for (const [index, light] of lights.entries()) {
    const [x, y, z] = light.position;
    offsets.set([x, y, z], index * 3);
    sizes[index] = light.size;
    // The quad's corner reaches size x sqrt 2 from its centre and the view
    // offset moves it size x 0.5 more: |position| + 2 x size holds both.
    radius = Math.max(radius, Math.hypot(x, y, z) + 2 * light.size);
  }
  geometry.setAttribute(
    "aOffset",
    new THREE.InstancedBufferAttribute(offsets, 3),
  );
  geometry.setAttribute("aSize", new THREE.InstancedBufferAttribute(sizes, 1));
  const tint = new THREE.InstancedBufferAttribute(
    new Float32Array(lights.length * 3),
    3,
  );
  tint.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("aTint", tint);
  geometry.instanceCount = lights.length;
  // Culled with the body, not by the unit quad.
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), radius);

  const material = new THREE.ShaderMaterial({
    name: "flashers",
    vertexShader: FLASHER_VERTEX_SHADER,
    fragmentShader: FLASHER_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    toneMapped: true,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = label;

  let lastTime = Number.NaN;
  let lastDistanceSquared = Number.NaN;

  function update(elapsedSeconds: number, cameraDistanceSquared: number): void {
    const time = Number.isFinite(elapsedSeconds) ? elapsedSeconds : 0;
    const distanceSquared = Number.isFinite(cameraDistanceSquared)
      ? cameraDistanceSquared
      : 0;
    if (time === lastTime && distanceSquared === lastDistanceSquared) return;
    lastTime = time;
    lastDistanceSquared = distanceSquared;

    let anyVisible = false;
    for (const [index, light] of lights.entries()) {
      const colour =
        light.colors[flasherColourIndex(light, time, light.colors.length)];
      const brightness = Math.min(
        Math.max(flasherBrightness(light, time), 0),
        1,
      );
      const fade = flasherDistanceFade(light.size, distanceSquared);
      if (fade > 0) anyVisible = true;
      const gain = brightness * fade;
      tint.setXYZ(
        index,
        (colour?.[0] ?? 0) * gain,
        (colour?.[1] ?? 0) * gain,
        (colour?.[2] ?? 0) * gain,
      );
    }
    tint.needsUpdate = true;
    // Oolite draws nothing past the no-draw distance; neither does the batch.
    mesh.visible = anyVisible;
  }

  update(0, 0);

  return {
    mesh,
    count: lights.length,
    update,
    dispose(): void {
      geometry.dispose();
      material.dispose();
    },
  };
}
