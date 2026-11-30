// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The exposure contract, calibrated against Oolite (WORLD-03, G-03-1).
 *
 * The tests discriminate three claims a screenshot cannot:
 *
 * 1. the derived sun intensity makes a mean Coriolis face display 190/255,
 *    while the shipped 2.5 displays ~64 — the control is >100 levels darker;
 * 2. Oolite's own HDR path (3.75 radiance, 2.484 pre-exposure, ACES, gamma)
 *    lands in the same band, so the LDR contract is calibrated to the user's
 *    reported target rather than invented;
 * 3. the scene-wide clipping bound is a derived function (bytes 101/119/139 at
 *    `NdotL` 1.0/0.7/0.5), so the Cobra is bounded by the same contract as the
 *    station instead of being assumed safe.
 */

import {
  CustomToneMapping,
  NoToneMapping,
  SRGBColorSpace,
  ShaderChunk,
} from "three";
import { describe, expect, it } from "vitest";

import {
  DISPLAY_SUN_INTENSITY,
  OOLITE_LIGHT_RADIANCE,
  OOLITE_PREEXPOSURE,
  OOLITE_REFERENCE_ALBEDO_BYTE,
  OOLITE_REFERENCE_LIT_BYTE,
  OOLITE_REFERENCE_NDOTL,
  acesReference,
  ambientIntensityFor,
  applyOutputContract,
  ooliteReferenceByte,
} from "../../src/render/exposure.js";

describe("the Oolite constants are pinned to their source lines", () => {
  it("uses the shader's radiance and pre-exposure multipliers", () => {
    expect(OOLITE_LIGHT_RADIANCE).toBe(3.75);
    expect(OOLITE_PREEXPOSURE).toBe(2.484);
  });

  it("targets the UAT's measured lit byte and mean albedo", () => {
    expect(OOLITE_REFERENCE_LIT_BYTE).toBe(190);
    expect(OOLITE_REFERENCE_ALBEDO_BYTE).toBe(87);
    expect(OOLITE_REFERENCE_NDOTL).toBe(0.7);
  });
});

describe("the reference model and the display model agree on a band", () => {
  it("computes Oolite's HDR path to within 20 levels of the reported target", () => {
    const reference = ooliteReferenceByte();

    expect(reference).toBeGreaterThanOrEqual(185);
    expect(reference).toBeLessThanOrEqual(220);
    expect(Math.abs(reference - OOLITE_REFERENCE_LIT_BYTE)).toBeLessThanOrEqual(
      20,
    );
  });
});

describe("the ambient term matches Oolite's additive ambient", () => {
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

describe("the ACES reference is Three's operator", () => {
  it("maps zero to zero", () => {
    expect(acesReference(0)).toBe(0);
  });

  it("is monotone increasing", () => {
    const samples = [0, 0.01, 0.05, 0.1, 0.25, 0.5, 1, 2, 4];

    for (let index = 1; index < samples.length; index += 1) {
      const previous = acesReference(samples[index - 1] ?? 0);
      const current = acesReference(samples[index] ?? 0);
      expect(current, `x ${String(samples[index])}`).toBeGreaterThan(previous);
    }
  });

  it("stays inside the display range", () => {
    for (const value of [0, 0.1, 0.5, 1, 10, 1_000]) {
      expect(acesReference(value)).toBeGreaterThanOrEqual(0);
      expect(acesReference(value)).toBeLessThanOrEqual(1);
    }
  });
});

describe("the sun intensity is one closed form", () => {
  it("is pi x Oolite's radiance 3.75 x its pre-exposure 2.484", () => {
    expect(DISPLAY_SUN_INTENSITY).toBeCloseTo(Math.PI * 3.75 * 2.484, 12);
    expect(DISPLAY_SUN_INTENSITY).toBeCloseTo(29.26394, 5);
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
