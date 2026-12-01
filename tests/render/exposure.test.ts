// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The output contract (WORLD-03; Phase 22.3, WORLD-22): Oolite's final-pass
 * tone map installed as Three's custom tone map, one sRGB encode, exposure 1,
 * and the closed-form sun intensity that carries Oolite's light radiance and
 * pre-exposure. The chunk text itself is pinned in `tonemap.test.ts`.
 */

import {
  CustomToneMapping,
  HalfFloatType,
  NoToneMapping,
  SRGBColorSpace,
  ShaderChunk,
} from "three";
import { describe, expect, it } from "vitest";

import {
  DISPLAY_AMBIENT_INTENSITY,
  DISPLAY_EMISSIVE_SCALE,
  DISPLAY_SUN_INTENSITY,
  MAX_PIXEL_RATIO,
  OOLITE_LIGHT_RADIANCE,
  OOLITE_PREEXPOSURE,
  OUTPUT_BUFFER_TYPE,
  applyOutputContract,
} from "../../src/render/exposure.js";
import { OUTPUT_ARCHITECTURE } from "../../src/render/oolite-output.js";

describe("the Oolite constants are pinned to their source lines", () => {
  it("uses the shader's radiance and pre-exposure multipliers", () => {
    expect(OOLITE_LIGHT_RADIANCE).toBe(3.75);
    expect(OOLITE_PREEXPOSURE).toBe(2.484);
  });
});

describe("the ambient intensity is one closed form", () => {
  it("is pi x Oolite's pre-exposure 2.484, the scale for Oolite's ambient colour", () => {
    expect(DISPLAY_AMBIENT_INTENSITY).toBeCloseTo(Math.PI * 2.484, 12);
  });
});

describe("the sun intensity is one closed form", () => {
  it("is pi x Oolite's radiance 3.75 x its pre-exposure 2.484", () => {
    expect(DISPLAY_SUN_INTENSITY).toBeCloseTo(Math.PI * 3.75 * 2.484, 12);
    expect(DISPLAY_SUN_INTENSITY).toBeCloseTo(29.26394, 5);
  });
});

describe("the emissive scale is Oolite's pre-exposure", () => {
  it("equals 2.484, the factor Oolite applies to the whole fragment", () => {
    expect(Math.abs(DISPLAY_EMISSIVE_SCALE - 2.484)).toBeLessThanOrEqual(1e-12);
  });
});

describe("applyOutputContract owns the renderer output state", () => {
  it("installs Oolite's tone map and sets the custom tone map, sRGB and exposure 1", () => {
    const target = {
      outputColorSpace: "linear-srgb",
      toneMapping: NoToneMapping,
      toneMappingExposure: 2.5,
    };
    const chunks = {
      tonemapping_pars_fragment: ShaderChunk.tonemapping_pars_fragment,
    };

    applyOutputContract(target, chunks);

    expect(target.outputColorSpace).toBe(SRGBColorSpace);
    expect(target.toneMapping).toBe(CustomToneMapping);
    expect(target.toneMappingExposure).toBe(1);
    expect(chunks.tonemapping_pars_fragment).toContain("OOLITE_ACES_FILM");
  });
});

// The decided values as literals, not recomputed from the production ternary,
// so an edit to the route or to either arm fails here (code review IN-10).
describe("the decided output route: plan 22.3-05's HDR buffer", () => {
  it("is the HDR route", () => {
    expect(OUTPUT_ARCHITECTURE).toBe("hdr-buffer");
  });

  it("draws into a half-float buffer", () => {
    expect(OUTPUT_BUFFER_TYPE).toBe(HalfFloatType);
  });

  it("caps the pixel ratio at 1.5 (owner, 2026-11-30)", () => {
    expect(MAX_PIXEL_RATIO).toBe(1.5);
  });
});
