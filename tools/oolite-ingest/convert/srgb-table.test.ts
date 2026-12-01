// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The committed sRGB tables against the render helpers (Phase 22.3, plan 07;
 * DATA-08). The tables, not a transcendental, decide the emissive atlas bytes;
 * these cases pin them to `src/render/color.ts`, the one place the converter
 * tree touches the render helpers. This file calls no transcendental itself.
 */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { linearToSrgb, srgbToLinear } from "../../../src/render/color.js";

import {
  SRGB_BYTE_TO_LINEAR,
  SRGB_ROUND_UP_AT,
  encodeLinearToSrgbByte,
} from "./srgb-table.js";

const REPO_ROOT = process.cwd();
const MODELS_DIR = join(REPO_ROOT, "public/models");

/** The byte the render helpers give for `mask` decoded and scaled by `tint`. */
function helperByte(mask: number, tint: number): number {
  return Math.round(255 * linearToSrgb(srgbToLinear(mask / 255) * tint));
}

/** The JSON chunk of a committed GLB. */
function glbJson(path: string): unknown {
  const bytes = readFileSync(path);
  const length = bytes.readUInt32LE(12);
  return JSON.parse(bytes.subarray(20, 20 + length).toString("utf8"));
}

/** Every emission tint component of the committed merged NPC GLBs' extras. */
function committedMergedTintComponents(): number[] {
  const components = new Set<number>();
  for (const file of readdirSync(MODELS_DIR)) {
    if (!file.endsWith(".glb")) continue;
    const json = glbJson(join(MODELS_DIR, file)) as {
      materials?: {
        extras?: {
          oolite?: {
            merged?: { emissionModulateColorNormalized: number[] }[];
          };
        };
      }[];
    };
    for (const material of json.materials ?? []) {
      for (const source of material.extras?.oolite?.merged ?? []) {
        for (const value of source.emissionModulateColorNormalized) {
          components.add(value);
        }
      }
    }
  }
  return [...components];
}

describe("SRGB_BYTE_TO_LINEAR", () => {
  it("has 256 entries, each the render helper's decode of b / 255", () => {
    expect(SRGB_BYTE_TO_LINEAR).toHaveLength(256);
    SRGB_BYTE_TO_LINEAR.forEach((value, b) => {
      expect(
        Math.abs(value - srgbToLinear(b / 255)),
        `byte ${String(b)}`,
      ).toBeLessThanOrEqual(1e-12);
    });
  });
});

describe("SRGB_ROUND_UP_AT", () => {
  it("has 256 entries: 0, then the decode of (b - 0.5) / 255", () => {
    expect(SRGB_ROUND_UP_AT).toHaveLength(256);
    expect(SRGB_ROUND_UP_AT[0]).toBe(0);
    for (let b = 1; b < 256; b++) {
      const expected = srgbToLinear((b - 0.5) / 255);
      expect(
        Math.abs((SRGB_ROUND_UP_AT[b] ?? Number.NaN) - expected),
        `byte ${String(b)}`,
      ).toBeLessThanOrEqual(1e-12);
    }
  });

  it("rises strictly", () => {
    for (let b = 1; b < 256; b++) {
      expect(SRGB_ROUND_UP_AT[b] ?? 0).toBeGreaterThan(
        SRGB_ROUND_UP_AT[b - 1] ?? 0,
      );
    }
  });
});

describe("encodeLinearToSrgbByte", () => {
  it("round-trips every byte's decoded value", () => {
    SRGB_BYTE_TO_LINEAR.forEach((value, b) => {
      expect(encodeLinearToSrgbByte(value), `byte ${String(b)}`).toBe(b);
    });
  });

  it("clamps: 0 and below and every non-finite value give 0; finite 1 and above give 255", () => {
    expect(encodeLinearToSrgbByte(0)).toBe(0);
    expect(encodeLinearToSrgbByte(-0.5)).toBe(0);
    expect(encodeLinearToSrgbByte(Number.NaN)).toBe(0);
    expect(encodeLinearToSrgbByte(Number.NEGATIVE_INFINITY)).toBe(0);
    // The documented contract (code review IN-13): +Infinity is non-finite.
    expect(encodeLinearToSrgbByte(Number.POSITIVE_INFINITY)).toBe(0);
    expect(encodeLinearToSrgbByte(1)).toBe(255);
    expect(encodeLinearToSrgbByte(2)).toBe(255);
    expect(encodeLinearToSrgbByte(Number.MAX_VALUE)).toBe(255);
  });

  it("equals the render helpers' round(255 x linearToSrgb(decode(m) x t)) for every mask byte on a 1,025-point tint grid and every committed tint", () => {
    const tints: number[] = [];
    for (let step = 0; step <= 1024; step++) tints.push(step / 1024);
    const committed = committedMergedTintComponents();
    // The merged NPC hulls carry real tints (the Viper's 0.7325, moraymed's 0.2).
    expect(committed.length).toBeGreaterThan(3);
    tints.push(...committed);
    let mismatches = 0;
    let cases = 0;
    for (let mask = 0; mask < 256; mask++) {
      for (const tint of tints) {
        cases += 1;
        const table = encodeLinearToSrgbByte(
          (SRGB_BYTE_TO_LINEAR[mask] ?? 0) * tint,
        );
        if (table !== helperByte(mask, tint)) mismatches += 1;
      }
    }
    expect(cases).toBeGreaterThanOrEqual(256 * 1025);
    expect(mismatches).toBe(0);
  });
});
