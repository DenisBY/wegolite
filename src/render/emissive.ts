// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Oolite's emission on a hull material (Phase 22.3, WORLD-22; FIDELITY E-241).
 *
 * Oolite multiplies a material's emission map by its `emission_modulate_color`
 * (`emissionColor *= gl_FrontMaterial.emission`,
 * `oolite-default-shader.fragment:383-395`; the GL emission colour is the
 * modulate colour whenever an emission map is present,
 * `OOMaterialConvenienceCreators.m:445-449`) and the whole fragment by its
 * pre-exposure (`:509`). Three adds `emissive x emissiveIntensity` (times the
 * map) to the outgoing light before the tone map, so the authored tint goes on
 * `emissive` and the pre-exposure on `emissiveIntensity`
 * (`DISPLAY_EMISSIVE_SCALE`).
 *
 * This module is hull-neutral, and the asset cache is its one caller: it
 * applies the contract once to every loaded material (`applyEmissiveContract`),
 * and every body that clones a cached material (the station, the buoys, the
 * Cobra) inherits the values through `Material.clone()` (code review WR-05).
 * The writes are assignments, never multiplications, so the scale cannot
 * compound.
 *
 * `emissionModulateColorNormalized` is the authored per-channel factor the GLB
 * extras carry (the Coriolis hull layers `(26.474, 26.592, 12.866)`, its dock
 * `(0.952, 0.963, 0.882)`, from `shipdata.plist`). It crosses from a compiled
 * asset into shader uniforms, so it is validated before use (T-3-32): finite,
 * at least three components, a positive peak, each component clamped.
 */

import type { MeshStandardMaterial } from "three";

import { DISPLAY_EMISSIVE_SCALE } from "./exposure.js";

/** The largest authored component accepted; a corrupted asset clamps here. */
export const MAX_EMISSIVE_COMPONENT = 64;

/**
 * The GLB extras the helper reads (`material.userData.oolite`): an unmerged
 * material's authored triple, or a merged hull's per-source list.
 */
export interface OoliteMaterialExtras {
  readonly emissionModulateColorNormalized?: unknown;
  readonly merged?: unknown;
}

/** Clamp one authored component so a corrupted asset cannot reach Infinity. */
function clampEmissiveComponent(value: number): number {
  if (value <= 0) return 0;
  if (value >= MAX_EMISSIVE_COMPONENT) return MAX_EMISSIVE_COMPONENT;
  return value;
}

/**
 * The neutral emission: the map at its own level times the pre-exposure.
 *
 * GLTFLoader gives every material `emissiveFactor (1, 1, 1)`, so the baked
 * emission map shows unchanged, at Oolite's pre-exposure. Used when the GLB
 * carries no usable triple and for a merged hull, whose tints are in the atlas
 * texels.
 */
function applyNeutralEmissive(material: MeshStandardMaterial): void {
  material.emissiveIntensity = DISPLAY_EMISSIVE_SCALE;
}

/**
 * Apply a material's authored per-channel emission and Oolite's pre-exposure.
 *
 * Normalising by the peak keeps the product exact: `emissive.r x
 * emissiveIntensity` equals the authored red component times
 * `DISPLAY_EMISSIVE_SCALE` for every channel, while Three's `Color` stays in
 * `[0, 1]` and the intensity carries the gain (the hull layers' 26.59 and the
 * dock's 0.963, each times 2.484). The authored components are clamped at
 * `MAX_EMISSIVE_COMPONENT` before the scale. Both writes are assignments.
 *
 * A material without an emission map keeps its emissive colour (black from
 * GLTFLoader) and takes only the scale, whatever triple its extras carry:
 * Oolite's GL emission is the modulate colour only when an emission map is
 * present (`OOMaterialConvenienceCreators.m:445-449`), so such a material does
 * not glow.
 *
 * A merged material (`userData.oolite.merged`, the content build's per-hull
 * atlas) takes the neutral branch: one material has one `emissive` colour, so
 * the converter bakes each part's tint into its region of the emissive atlas
 * (`tools/oolite-ingest/convert/atlas.ts`), and tinting here would apply it a
 * second time.
 *
 * GLTFLoader copies the GLB `extras` object straight onto `material.userData`,
 * and `Material.clone()` deep-copies it, so a loaded material and its clone
 * take one path.
 */
export function applyAuthoredEmissive(material: MeshStandardMaterial): void {
  if (material.emissiveMap === null) {
    applyNeutralEmissive(material);
    return;
  }
  const extras = (material.userData as { oolite?: OoliteMaterialExtras })
    .oolite;
  if (Array.isArray(extras?.merged)) {
    applyNeutralEmissive(material);
    return;
  }
  const triple = extras?.emissionModulateColorNormalized;
  if (!Array.isArray(triple)) {
    applyNeutralEmissive(material);
    return;
  }

  const [redValue, greenValue, blueValue] = triple as readonly unknown[];
  if (
    typeof redValue !== "number" ||
    !Number.isFinite(redValue) ||
    typeof greenValue !== "number" ||
    !Number.isFinite(greenValue) ||
    typeof blueValue !== "number" ||
    !Number.isFinite(blueValue)
  ) {
    // A NaN component would poison the whole material; treat it as absent.
    applyNeutralEmissive(material);
    return;
  }

  const red = clampEmissiveComponent(redValue);
  const green = clampEmissiveComponent(greenValue);
  const blue = clampEmissiveComponent(blueValue);
  const peak = Math.max(red, green, blue);
  if (peak <= 0) {
    applyNeutralEmissive(material);
    return;
  }

  material.emissive.setRGB(red / peak, green / peak, blue / peak);
  material.emissiveIntensity = peak * DISPLAY_EMISSIVE_SCALE;
}
