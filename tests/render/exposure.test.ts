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
  UnsignedByteType,
} from "three";
import { describe, expect, it } from "vitest";

import {
  DISPLAY_EMISSIVE_SCALE,
  DISPLAY_SUN_INTENSITY,
  MAX_PIXEL_RATIO,
  OOLITE_LIGHT_RADIANCE,
  OOLITE_PREEXPOSURE,
  OUTPUT_BUFFER_TYPE,
  ambientIntensityFor,
  applyOutputContract,
} from "../../src/render/exposure.js";
import { OUTPUT_ARCHITECTURE } from "../../src/render/oolite-output.js";

describe("the Oolite constants are pinned to their source lines", () => {
  it("uses the shader's radiance and pre-exposure multipliers", () => {
    expect(OOLITE_LIGHT_RADIANCE).toBe(3.75);
    expect(OOLITE_PREEXPOSURE).toBe(2.484);
  });
});

describe("the interim white ambient intensity (plan 22.3-10 replaces it)", () => {
  it("turns Lave's 0.1 into pi * 0.1", () => {
    expect(ambientIntensityFor(0.1)).toBeCloseTo(0.3141592653589793, 12);
    expect(ambientIntensityFor(0.1)).toBeCloseTo(Math.PI * 0.1, 12);
  });

  it("clamps an out-of-range or non-finite level instead of emitting NaN", () => {
    expect(ambientIntensityFor(0)).toBe(0);
    expect(ambientIntensityFor(-1)).toBe(0);
    expect(ambientIntensityFor(2)).toBeCloseTo(Math.PI, 12);
    expect(ambientIntensityFor(Number.NaN)).toBe(0);
    expect(ambientIntensityFor(Number.POSITIVE_INFINITY)).toBe(Math.PI);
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

describe("the output buffer and the pixel-ratio cap follow plan 22.3-05's architecture", () => {
  it("draws into a half-float buffer on the HDR route and an 8-bit one per material", () => {
    const expected =
      OUTPUT_ARCHITECTURE === "hdr-buffer" ? HalfFloatType : UnsignedByteType;

    expect(OUTPUT_BUFFER_TYPE).toBe(expected);
  });

  it("caps the pixel ratio at 1.5 on the HDR route (owner, 2026-11-30) and at 2 per material", () => {
    const expected = OUTPUT_ARCHITECTURE === "hdr-buffer" ? 1.5 : 2;

    expect(MAX_PIXEL_RATIO).toBe(expected);
  });
});
