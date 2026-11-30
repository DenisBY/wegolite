// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Lave's planet: one sphere, one procedural `ShaderMaterial` (D-01, D-02).
 *
 * Every uniform comes from the compiled `g0-s7` record — palette, polar
 * colours, land/cloud fractions, air density, the ambient level and the
 * per-channel terminator thresholds — and the noise seed is the authored
 * six-byte `random_seed` string hashed with `fnv1a32`. Nothing is hardcoded
 * except the tessellation (which only affects the silhouette), Oolite's
 * `percent_ice` default and the relief scale (presentation tuning documented
 * where it is declared).
 *
 * The spin is presentation-only but must come from the simulation clock:
 * `update(elapsedSeconds)` composes `axisAngle(0, 1, 0, rotationSpeed * t)` on
 * the mesh and rotates the sun direction into object space, so the terminator
 * stays fixed in space while the surface turns. No wall clock is read anywhere.
 */

import * as THREE from "three";
import type { System } from "../../content/types.js";
import { fnv1a32 } from "../../sim/hash.js";
import { axisAngle, clamp, rotateInverse } from "../../sim/math.js";
import type { Vec3 } from "../../sim/math.js";
import { LayoutError } from "../../sim/world/layout.js";
import { decodeColor3 } from "../color.js";
import { sceneLightingFor } from "../lighting.js";
import { createAtmosphere } from "./atmosphere.js";
import type { GraphicsQuality } from "../../settings/schema.js";
import {
  CLOUD_OCTAVES,
  HIGH_CLOUD_OCTAVES,
  HIGH_RELIEF_OCTAVES,
  calibrateClouds,
  calibrateSurface,
} from "../planet-noise.js";
import {
  PLANET_FRAGMENT_SHADER,
  PLANET_VERTEX_SHADER,
  highPlanetFragmentShader,
} from "../shaders/planet.glsl.js";

/** The GPU-facing planet: the mesh, its material, and the spin step. */
export interface PlanetBody {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.ShaderMaterial;
  /**
   * The atmosphere shell, present only at `high` quality. It is a child of
   * `mesh`; whoever disposes the planet must dispose its geometry and material.
   */
  readonly atmosphere?: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  /** Spin the surface and rotate the sun direction into object space. */
  update(elapsedSeconds: number): void;
}

const SURFACE_SEGMENTS = 192;
const RING_SEGMENTS = 96;

/**
 * Hash the authored seed string to a GLSL-friendly float in `[0, 64)`.
 *
 * The integer hash is divided by 2^32 before scaling so the uniform stays a
 * smooth, bounded offset for the noise lattice; the shader never sees the raw
 * 32-bit value (which a GLSL float cannot represent exactly).
 */
export function seedToUniform(seed: string): number {
  const hashed = Number.parseInt(fnv1a32(seed), 16) >>> 0;
  return (hashed / 0x1_0000_0000) * 64;
}

/**
 * Oolite's authored `percent_ice` default: `OOPlanetEntity.m:133-134` maps the
 * plist key to `polar_fraction = percent_ice / 100`, and a system without the
 * key gets 5%. The compiler does not project the key for the pinned snapshot,
 * so every pinned system currently takes this engine default; it is an Oolite
 * constant, not a rendering knob.
 */
const DEFAULT_PERCENT_ICE = 5;

/**
 * Oolite's presentation tuning for the Lambert relief, not a calibration output.
 *
 * Confirmed by measurement on the one-octave field (03-14): the mean `|dU|`
 * over the shaded land set is 0.00447 at one octave versus 0.00486 at three, so
 * the scale that held the approved 0.85 mean shade is unchanged. At 80,
 * `measuredReliefShade` reports mean 0.8519 / min 0.4636 / landShare 0.6499.
 */
export const RELIEF_SCALE = 80;

/**
 * Oolite's `ALBEDO_FACTOR` (`OOPlanetTextureGenerator.m:35`): "overall
 * darkening of everything, allowing better contrast for snow and specular
 * highlights". Oolite multiplies the six planet colours it reads by it in
 * their authored, encoded 0-1 form (`FloatRGBFromDictColor`, `:153-164, 702`:
 * land, sea, polar land, polar sea, cloud and polar cloud; never the air
 * colour), and the snow white of the peaks and the snowline (`:646, 673-675`)
 * is not scaled. Wegolite does the same at both quality levels.
 *
 * What it changes, with the numbers of the plan that ported it (Phase 22.3,
 * plan 11): the stored albedo falls, because 0.7 on the encoded colour is
 * about 0.45 to 0.58 of the decoded value (Lave's land 0.485, 0.463 and 0.575
 * by channel, 0.447 at a component of 1), where the former High-only factor of
 * 0.7 was applied after the decode. The lit side, though, now receives
 * Oolite's radiance and pre-exposure (`PLANET_LIGHT_RADIANCE` x
 * `PLANET_PREEXPOSURE`, 0.6701 x 3.75 x 2.484 = 6.24 at High's sub-solar
 * point, against 1 at Standard and 0.89 at High before) in place of the former
 * stand-in gain, so its radiance at the sub-solar point is about 2 to 4 times
 * what it was and it displays brighter (Lave's land at Standard from about
 * (95, 155, 32) to about (148, 190, 74)), while the night side is darker under
 * Oolite's tone-map toe (Lave's land from about (23, 43, 4) to about
 * (0, 7, 0)). It is never an overall loss of brightness.
 */
export const PLANET_ALBEDO_FACTOR = 0.7;

/**
 * A ground colour as Oolite's planet shader sees it: `ALBEDO_FACTOR` on the
 * authored, encoded component, then the decode to linear light.
 *
 * The palette is sRGB texture data (Oolite writes `255 * color` bytes and
 * decodes them before lighting, `oolite-default-planet.fragment:374`), so the
 * raw triple must never reach the shader: the fragment stage ends with
 * `<colorspace_fragment>`, which encodes once on output. `color.ts` stays
 * Three-free; the `Vector3` wrap happens here.
 */
function groundColor3(
  value: readonly [number, number, number, number],
): THREE.Vector3 {
  const [red, green, blue] = decodeColor3([
    value[0] * PLANET_ALBEDO_FACTOR,
    value[1] * PLANET_ALBEDO_FACTOR,
    value[2] * PLANET_ALBEDO_FACTOR,
    value[3],
  ]);
  return new THREE.Vector3(red, green, blue);
}

/**
 * A cloud colour as Oolite's cloud shader sees it: `ALBEDO_FACTOR` on the
 * authored component, never decoded. Oolite's cloud texture stores
 * `0.7 x authored` (`OOStandaloneAtmosphereGenerator.m:35, 107-108, 382`) and
 * `oolite-default-clouds.fragment:44-50` uses the sample as it is.
 */
function cloudColor3(
  value: readonly [number, number, number, number],
): THREE.Vector3 {
  return new THREE.Vector3(
    value[0] * PLANET_ALBEDO_FACTOR,
    value[1] * PLANET_ALBEDO_FACTOR,
    value[2] * PLANET_ALBEDO_FACTOR,
  );
}

/**
 * The air colour as Oolite binds it: the raw authored components, neither
 * scaled nor decoded (`airColorAsVector`, `OOPlanetEntity.m:797-803`; the
 * atmosphere shader uses it as it is, `oolite-default-atmosphere.fragment:84-92`).
 * Standard's rim stands in for the atmosphere shell, so it takes the shell's
 * colour form.
 */
function airColor3(
  value: readonly [number, number, number, number],
): THREE.Vector3 {
  return new THREE.Vector3(value[0], value[1], value[2]);
}

/** Wrap a light colour of `sceneLightingFor` (working space) for upload. */
function light3(value: readonly [number, number, number]): THREE.Vector3 {
  return new THREE.Vector3(value[0], value[1], value[2]);
}

/**
 * The authored terminator vector is not a colour: each component is the cosine
 * of the angle at which that channel reaches full light (`0.105, 0.18, 0.28`
 * for Lave), so it is uploaded unchanged and the shader saturates red first.
 * The night side is Oolite's ambient colour (the ships' ambient), applied
 * through Oolite's `(0.8, 0.8, 1.0)` tint outside the day factor.
 */

/**
 * Build the planet body.
 *
 * `quality` selects the shader variant. `standard` (the default) is the
 * original material; `high` adds relief and cloud octaves.
 *
 * @throws {LayoutError} when `planetRadius` is not a positive finite number — a
 * zero-radius sphere would silently render nothing (V5 input validation).
 */
export function createPlanet(
  system: System,
  planetRadius: number,
  sunDir: Vec3,
  rotationSpeed: number,
  quality: GraphicsQuality = "standard",
): PlanetBody {
  if (!Number.isFinite(planetRadius) || planetRadius <= 0) {
    throw new LayoutError(
      `Wegolite: the planet radius must be positive and finite (received ${String(planetRadius)}).`,
    );
  }

  const seed = seedToUniform(system.random_seed);
  const polarFraction = clamp(
    (system.percent_ice ?? DEFAULT_PERCENT_ICE) / 100,
    0,
    1,
  );
  // The calibration is the level set: it is measured from the same field the
  // shader draws, so `land_fraction`, `cloud_fraction` and `percent_ice` are
  // true shares rather than threshold guesses (debug report 00:25).
  const surface = calibrateSurface(seed, system.land_fraction, polarFraction);
  // High compiles more relief and cloud octaves. The cloud threshold is
  // recalibrated at the same octave count, so coverage still equals the
  // authored `cloud_fraction`; the surface field is untouched.
  const high = quality === "high";
  const clouds = calibrateClouds(
    seed,
    system.cloud_fraction,
    high ? HIGH_CLOUD_OCTAVES : CLOUD_OCTAVES,
  );
  const sunDirUniform = {
    value: new THREE.Vector3(sunDir.x, sunDir.y, sunDir.z),
  };
  const timeUniform = { value: 0 };
  const lighting = sceneLightingFor(system.sun_color, system.ambient_level);

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uSeed: { value: seed },
      uLandColor: { value: groundColor3(system.land_color) },
      uSeaColor: { value: groundColor3(system.sea_color) },
      uPolarLandColor: { value: groundColor3(system.polar_land_color) },
      uPolarSeaColor: { value: groundColor3(system.polar_sea_color) },
      uPolarCloudColor: { value: cloudColor3(system.polar_cloud_color) },
      uCloudColor: { value: cloudColor3(system.cloud_color) },
      uAirColor: { value: airColor3(system.air_color) },
      // Calibration: the shader normalises the raw field with (raw - lo) *
      // scale, then compares `q` against thresholds derived here. None of these
      // is hand-tuned; all come from the compiled record.
      uNoiseLo: { value: surface.noiseLo },
      uNoiseScale: { value: surface.noiseScale },
      uSeaBias: { value: surface.seaBias },
      uPoleValue: { value: surface.poleValue },
      uPolarCap: { value: surface.polarCap },
      // Two-thirds of the calibrated land-range top (`1 + uSeaBias`), Oolite's
      // snowline rule applied to this field; 0.28581 for Lave. The literal
      // `0.66667 * land_fraction` (0.43334) sits above the reachable top
      // (0.42871) and leaves the band empty.
      uMixHi: { value: surface.mixHi },
      uCloudNoiseLo: { value: clouds.noiseLo },
      uCloudNoiseScale: { value: clouds.noiseScale },
      uCloudThreshold: { value: clouds.threshold },
      // Presentation tuning, not a calibration output: the measured one-octave
      // height difference over the 0.006 rad relief step averages 0.00447
      // (0.00486 at three octaves), so 80 maps the mean slope to a 0.852 shade
      // and the steepest to 0.464. The plan's 4.0 was measured at under 0.1%
      // modulation (invisible).
      uReliefScale: { value: RELIEF_SCALE },
      uLandFraction: { value: system.land_fraction },
      uCloudFraction: { value: system.cloud_fraction },
      uCloudAlpha: { value: system.cloud_alpha },
      uAirDensity: { value: system.air_density },
      // The ships' light: the sun's diffuse colour and Oolite's ambient colour
      // (`oolite-default-planet.fragment:403-422` reads `DIFFUSE_LIGHT` and
      // `AMBIENT_LIGHT` from the same light the ships take).
      uSunDiffuse: { value: light3(lighting.sunDiffuse) },
      uAmbientColour: { value: light3(lighting.ambient) },
      // Night side: Oolite adds `AMBIENT_LIGHT * ambientColor` with
      // `ambientColor *= vec3(0.8, 0.8, 1.0)` (`:417`), outside the day factor.
      uAmbientTint: { value: new THREE.Vector3(0.8, 0.8, 1.0) },
      // Authored per system (`terminator_threshold_vector`); the shader applies
      // it per channel, so red saturates before green and blue.
      uTerminatorThreshold: {
        value: new THREE.Vector3(...system.terminatorThresholdVector),
      },
      uSunDir: sunDirUniform,
      uTime: timeUniform,
    },
    vertexShader: PLANET_VERTEX_SHADER,
    fragmentShader: high
      ? highPlanetFragmentShader({
          relief: HIGH_RELIEF_OCTAVES,
          cloud: HIGH_CLOUD_OCTAVES,
        })
      : PLANET_FRAGMENT_SHADER,
    depthWrite: true,
    side: THREE.FrontSide,
  });

  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(planetRadius, SURFACE_SEGMENTS, RING_SEGMENTS),
    material,
  );
  mesh.name = "planet";

  // High only: the halo is a second draw call and a transparent body, which
  // Standard's one-sphere contract (Phase 3 D-02) does not allow.
  const atmosphere = high
    ? createAtmosphere(system, planetRadius, sunDir)
    : undefined;
  if (atmosphere !== undefined) mesh.add(atmosphere);

  return {
    mesh,
    material,
    ...(atmosphere === undefined ? {} : { atmosphere }),
    update(elapsedSeconds: number): void {
      const planetQuat = axisAngle(0, 1, 0, rotationSpeed * elapsedSeconds);
      mesh.quaternion.set(
        planetQuat.x,
        planetQuat.y,
        planetQuat.z,
        planetQuat.w,
      );

      // The sun direction is a world vector; the shader compares it against
      // object-space normals, so it must be inverse-rotated by the same spin.
      const objectSunDir = rotateInverse(planetQuat, sunDir);
      sunDirUniform.value.set(objectSunDir.x, objectSunDir.y, objectSunDir.z);
      timeUniform.value = elapsedSeconds;
    },
  };
}
