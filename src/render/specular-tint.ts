// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The sun's specular colour on every hull (Phase 22.3 plan 10, decision S2 of
 * plan 22.3-05; FIDELITY E-234).
 *
 * Oolite lights a ship with one light, `GL_LIGHT1`, whose specular colour is
 * the white-blended sun colour `c` and whose diffuse colour is its paler mix
 * `0.5 x (1 + c)` (`OOSunEntity.m:90-97`); the default shader multiplies the
 * specular lobe by `LIGHTSRC_RADIANCE_SPECULAR`, the specular colour
 * (`oolite-default-shader.fragment:36, 497`). A `THREE.DirectionalLight` has
 * one colour, which `src/render/system-scene.ts` sets to the diffuse. This
 * module carries the ratio `specular / diffuse` per channel onto the direct
 * specular term only, through one material hook: r187's
 *
 * ```glsl
 * reflectedLight.directSpecular += irradiance * specularBRDF * material.multiScatteringCompensation;
 * ```
 *
 * (`lights_physical_pars_fragment.glsl.js:595`) becomes the same line times
 * the shared uniform `uSunSpecularTint`, so the specular takes Oolite's sun
 * specular colour while the diffuse term and its `(1 - F)` factor stay as they
 * are. The lobe itself stays Three's GGX at F0 0.04, not Oolite's (E-234 records
 * that difference and the factor pi between the two specular scales).
 *
 * The tint is right only while the sun is the one direct light a hooked hull
 * sees: every direct light's specular passes through the hooked line. The
 * scenes hold one directional light and one ambient light (the scene tests
 * count them, and `tests/render/specular-tint.test.ts` scans `src/` for any
 * other light constructor).
 *
 * The hook is one module-level function, `specularTintOnBeforeCompile`, shared
 * by every hooked material with one constant program key, so every hull shares
 * one program per variant (S2 condition of the plan 22.3-05 vote). Three
 * r187's `Material.copy` copies `userData` but not `onBeforeCompile`, so a
 * cloned material is hooked again (`cloneMaterials` in
 * `src/render/bodies/station.ts`), and the idempotence check compares the
 * function itself, never a copied flag.
 */

import * as THREE from "three";

import type { Rgb, SceneLighting } from "./lighting.js";
import { isMesh, meshMaterials } from "./mesh.js";

/** The Three release whose physical lights chunk this hook was written against. */
const WRITTEN_AGAINST = "three 0.187.0";

/** r187's direct specular line (`lights_physical_pars_fragment.glsl.js:595`). */
const DIRECT_SPECULAR_LINE =
  "reflectedLight.directSpecular += irradiance * specularBRDF * material.multiScatteringCompensation;";

/** The same line with Oolite's sun specular / diffuse ratio. */
const TINTED_SPECULAR_LINE =
  "reflectedLight.directSpecular += irradiance * uSunSpecularTint * specularBRDF * material.multiScatteringCompensation;";

const LIGHTS_CHUNK_INCLUDE = "#include <lights_physical_pars_fragment>";

/** The one program key every hooked material returns. */
const PROGRAM_CACHE_KEY = "wegolite-specular-tint-v1";

/**
 * The one shared uniform every hooked program reads, `uSunSpecularTint`.
 *
 * It is one value for every drawn scene: `createSystemScene` writes it for the
 * system it builds (the scene manager installs that scene at once; only a
 * failed viewport step between the two would leave the previous scene drawn
 * with the new tint), and the menu scene writes it at boot.
 */
export const SUN_SPECULAR_TINT: { readonly value: THREE.Vector3 } = {
  value: new THREE.Vector3(1, 1, 1),
};

/** One ratio channel: a zero or non-finite diffuse gives the neutral 1. */
function ratio(specular: number, diffuse: number): number {
  const value = specular / diffuse;
  return diffuse > 0 && Number.isFinite(value) ? value : 1;
}

/**
 * Oolite's sun specular colour over its diffuse colour, per channel: the
 * factor that turns the light's (diffuse) colour into the specular colour.
 * White suns give (1, 1, 1); Biramabi about (0.61744, 0.90189, 0.93373).
 */
export function sunSpecularTintFor(lighting: SceneLighting): Rgb {
  const { sunSpecular: s, sunDiffuse: d } = lighting;
  return [ratio(s[0], d[0]), ratio(s[1], d[1]), ratio(s[2], d[2])];
}

/** Write the shared tint every hooked program reads. */
export function setSunSpecularTint(rgb: Rgb): void {
  SUN_SPECULAR_TINT.value.set(rgb[0], rgb[1], rgb[2]);
}

/**
 * The physical fragment `fragmentShader` with its lights chunk expanded from
 * `lightsChunk` and the direct specular line tinted, plus the uniform's
 * declaration. Throws by name when the include or the line is not found
 * exactly once, so a Three upgrade cannot drop the tint silently.
 */
export function specularTintPatch(
  fragmentShader: string,
  lightsChunk: string,
): string {
  if (fragmentShader.split(LIGHTS_CHUNK_INCLUDE).length !== 2) {
    throw new Error(
      `Wegolite: the fragment shader has no single ${LIGHTS_CHUNK_INCLUDE}; the specular tint hook applies to MeshStandardMaterial only (written against ${WRITTEN_AGAINST}).`,
    );
  }
  if (lightsChunk.split(DIRECT_SPECULAR_LINE).length !== 2) {
    throw new Error(
      `Wegolite: three's direct specular line moved; the specular tint hook needs updating (written against ${WRITTEN_AGAINST}).`,
    );
  }
  // Replacer functions, not replacement strings: a `$&`, `` $` ``, `$'` or `$$`
  // in a future chunk must be copied as it is, not expanded (code review IN-12).
  const tinted = lightsChunk.replace(
    DIRECT_SPECULAR_LINE,
    () => TINTED_SPECULAR_LINE,
  );
  return fragmentShader.replace(
    LIGHTS_CHUNK_INCLUDE,
    () => `uniform vec3 uSunSpecularTint;\n${tinted}`,
  );
}

/**
 * The one hook every hooked material shares: tint the direct specular and add
 * the shared uniform. Three calls it once per program build
 * (`WebGLRenderer.js:2272`), with the program's uniforms already cloned.
 */
export function specularTintOnBeforeCompile(shader: {
  fragmentShader: string;
  uniforms: Record<string, THREE.IUniform>;
}): void {
  shader.fragmentShader = specularTintPatch(
    shader.fragmentShader,
    THREE.ShaderChunk.lights_physical_pars_fragment,
  );
  shader.uniforms["uSunSpecularTint"] = SUN_SPECULAR_TINT;
}

function specularTintProgramKey(): string {
  return PROGRAM_CACHE_KEY;
}

/**
 * Whether `material` carries the one shared hook: compared by function
 * identity, never by a flag, because `Material.clone()` copies `userData` but
 * not `onBeforeCompile`.
 */
export function hasSpecularTintHook(material: THREE.Material): boolean {
  return material.onBeforeCompile === specularTintOnBeforeCompile;
}

/**
 * Hook one hull material. Applying it twice changes nothing; a material that
 * already carries another `onBeforeCompile` is refused by name, so two hooks
 * cannot overwrite each other silently.
 */
export function applySpecularTintHook(
  material: THREE.MeshStandardMaterial,
): void {
  if (hasSpecularTintHook(material)) return;
  if (Object.hasOwn(material, "onBeforeCompile")) {
    throw new Error(
      `Wegolite: the material "${material.name}" already has an onBeforeCompile; the specular tint hook cannot be combined with it.`,
    );
  }
  material.onBeforeCompile = specularTintOnBeforeCompile;
  material.customProgramCacheKey = specularTintProgramKey;
}

/** Hook every `MeshStandardMaterial` (hulls) under a loaded or cloned model. */
export function applySpecularTintHooks(root: THREE.Object3D): void {
  root.traverse((object) => {
    if (!isMesh(object)) return;
    for (const material of meshMaterials(object)) {
      if (material instanceof THREE.MeshStandardMaterial) {
        applySpecularTintHook(material);
      }
    }
  });
}
