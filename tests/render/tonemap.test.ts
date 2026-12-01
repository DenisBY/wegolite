// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Oolite's final-pass tone map as Three's `CustomToneMapping` (Phase 22.3,
 * WORLD-22, E-226, E-227).
 *
 * The chunk text is pinned to Oolite's constants through plan 22.3-05's model
 * matrices (both copied from `oolite-final.fragment`, so a typo in either
 * fails) and to every statement after them verbatim (the rational fit, the
 * encode and the sRGB decode, code review WR-02), and the installer is driven on copied chunk tables only: it mutates
 * the object it is given, and Three's global `ShaderChunk` stays untouched in
 * this worker.
 */

import { ShaderChunk } from "three";
import { describe, expect, it } from "vitest";

import {
  OOLITE_ACES_M1,
  OOLITE_ACES_M2,
  OOLITE_HIGHLIGHTS_FIX_LMT,
} from "../../src/render/oolite-output.js";
import {
  OOLITE_TONE_MAPPING_GLSL,
  installOoliteToneMapping,
} from "../../src/render/shaders/tonemap.glsl.js";

const R187_DEFAULT = "vec3 CustomToneMapping( vec3 color ) { return color; }";
const NAMED_ERROR =
  "Wegolite: three's tonemapping_pars_fragment has no default CustomToneMapping body; the Oolite tone map cannot be installed.";

/** The numbers of the GLSL `const mat3 <name> = mat3( ... )` constructor, in order. */
function matrixNumbers(glsl: string, name: string): number[] {
  const match = new RegExp(
    String.raw`const mat3 ${name} = mat3\(([^)]*)\)`,
  ).exec(glsl);
  if (match === null) throw new Error(`no const mat3 ${name} in the chunk`);
  return (match[1] ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0)
    .map(Number);
}

function countOf(text: string, needle: string): number {
  return text.split(needle).length - 1;
}

/** A copy of Three's real chunk table entry, never the global itself. */
function copiedChunks(): { tonemapping_pars_fragment: string } {
  return { tonemapping_pars_fragment: ShaderChunk.tonemapping_pars_fragment };
}

describe("the chunk carries Oolite's ACESFilm constants", () => {
  it("has the 27 matrix numbers of plan 22.3-05's model, in order", () => {
    expect(matrixNumbers(OOLITE_TONE_MAPPING_GLSL, "m1")).toEqual([
      ...OOLITE_ACES_M1,
    ]);
    expect(matrixNumbers(OOLITE_TONE_MAPPING_GLSL, "m2")).toEqual([
      ...OOLITE_ACES_M2,
    ]);
    expect(matrixNumbers(OOLITE_TONE_MAPPING_GLSL, "highlightsFixLMT")).toEqual(
      [...OOLITE_HIGHLIGHTS_FIX_LMT],
    );
  });

  it("applies the LMT after m1 as Oolite does, then Oolite's encode and the sRGB decode", () => {
    // Each statement after the matrices, verbatim: Oolite's input product (with
    // the 65504 half-float clamp, WR-01) and rational fit
    // (oolite-final.fragment:209-212), the clamp of the fit, Oolite's
    // pow(1/2.2) encode (:848), and the IEC sRGB decode with its mix arms in
    // order (the linear arm below 0.04045).
    for (const line of [
      "vec3 v = m1 * min( color, vec3( 65504.0 ) ) * highlightsFixLMT;",
      "vec3 a = v * ( v + 0.0245786 ) - 0.000090537;",
      "vec3 b = v * ( 0.983729 * v + 0.4329510 ) + 0.238081;",
      "vec3 aces = clamp( m2 * ( a / b ), 0.0, 1.0 );",
      "vec3 g = pow( aces, vec3( 1.0 / 2.2 ) );",
      "return mix( pow( ( g + 0.055 ) / 1.055, vec3( 2.4 ) ), g / 12.92, step( g, vec3( 0.04045 ) ) );",
    ]) {
      expect(OOLITE_TONE_MAPPING_GLSL).toContain(line);
    }
  });

  it("starts with the marker line naming its source", () => {
    expect(OOLITE_TONE_MAPPING_GLSL.split("\n")[0]).toMatch(
      /^\/\/ OOLITE_ACES_FILM.*oolite-final\.fragment:187-212, 848 \(7437f22\)$/,
    );
  });

  it("uses none of <common>'s helpers and no GLSL ES 3.00-only syntax (the output pass's constraint)", () => {
    for (const forbidden of [
      /\bsaturate\(/,
      /\bpow2\(/,
      /\bPI\b/,
      /\bEPSILON\b/,
      /\bluminance\(/,
      /\btexture\(/,
      /\b(?:in|out)\s+(?:vec|float|mat)/,
      /#version/,
    ]) {
      expect(OOLITE_TONE_MAPPING_GLSL, String(forbidden)).not.toMatch(
        forbidden,
      );
    }
  });
});

describe("installOoliteToneMapping", () => {
  it("replaces r187's default body in a copy of Three's real chunk, leaving one definition", () => {
    const chunks = copiedChunks();
    expect(chunks.tonemapping_pars_fragment).toContain(R187_DEFAULT);

    installOoliteToneMapping(chunks);

    expect(chunks.tonemapping_pars_fragment).not.toContain(R187_DEFAULT);
    expect(
      countOf(chunks.tonemapping_pars_fragment, "CustomToneMapping("),
    ).toBe(1);
    expect(countOf(chunks.tonemapping_pars_fragment, "OOLITE_ACES_FILM")).toBe(
      1,
    );
    expect(chunks.tonemapping_pars_fragment).toContain(
      OOLITE_TONE_MAPPING_GLSL,
    );
  });

  it("is idempotent: a second install changes nothing", () => {
    const chunks = copiedChunks();
    installOoliteToneMapping(chunks);
    const once = chunks.tonemapping_pars_fragment;

    installOoliteToneMapping(chunks);

    expect(chunks.tonemapping_pars_fragment).toBe(once);
    expect(countOf(once, "OOLITE_ACES_FILM")).toBe(1);
  });

  it("refuses by name a chunk whose CustomToneMapping body is not r187's default", () => {
    const chunks = {
      tonemapping_pars_fragment: ShaderChunk.tonemapping_pars_fragment.replace(
        R187_DEFAULT,
        "vec3 CustomToneMapping( vec3 color ) { return color * 0.5; }",
      ),
    };

    expect(() => {
      installOoliteToneMapping(chunks);
    }).toThrow(NAMED_ERROR);
  });

  it("refuses by name a chunk with no CustomToneMapping at all", () => {
    expect(() => {
      installOoliteToneMapping({
        tonemapping_pars_fragment: "uniform float x;",
      });
    }).toThrow(NAMED_ERROR);
  });
});
