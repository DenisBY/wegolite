// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The specular tint hook (Phase 22.3 plan 10, S2; FIDELITY E-234).
 *
 * Oolite lights a hull with one light whose diffuse colour is
 * `0.5 x (1 + c)` and whose specular colour is the white-blended sun colour
 * `c` (`OOSunEntity.m:90-97`). A `THREE.DirectionalLight` has one colour, the
 * diffuse, so the hook multiplies Three's direct specular by the shared
 * uniform `uSunSpecularTint = specular / diffuse`. These cases drive the hook
 * through Three r187's real physical fragment text (`ShaderLib.physical`) on a
 * plain shader object; no global chunk is mutated.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";

import * as THREE from "three";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";

import { sceneLightingFor, type Rgb } from "../../src/render/lighting.js";
import {
  SUN_SPECULAR_TINT,
  applySpecularTintHook,
  setSunSpecularTint,
  hasSpecularTintHook,
  specularTintOnBeforeCompile,
  specularTintPatch,
  sunSpecularTintFor,
} from "../../src/render/specular-tint.js";
import {
  lineOf,
  listSrcFiles,
  withoutComments,
} from "../guards/source-scan.js";

/** r187's direct-specular line (`lights_physical_pars_fragment.glsl.js:595`). */
const DIRECT_SPECULAR =
  "reflectedLight.directSpecular += irradiance * specularBRDF * material.multiScatteringCompensation;";
const TINTED_SPECULAR =
  "reflectedLight.directSpecular += irradiance * uSunSpecularTint * specularBRDF * material.multiScatteringCompensation;";

const BOTH_CHUNKS =
  /#include\s*<tonemapping_fragment>[\s\S]*#include\s*<colorspace_fragment>/;

const compiledSystem = z.object({
  name: z.string(),
  sun_color: z.array(z.number()),
  ambient_level: z.number(),
});

function galaxyZero(id: number): z.infer<typeof compiledSystem> {
  const raw: unknown = JSON.parse(
    readFileSync(
      new URL("../../src/content/generated/systems/g0.json", import.meta.url),
      "utf8",
    ),
  );
  const record = z.array(compiledSystem).parse(raw)[id];
  if (record === undefined) throw new Error(`no system ${String(id)} in g0`);
  return record;
}

/** A plain shader object from Three's own physical program texts. */
function physicalShader(): {
  fragmentShader: string;
  vertexShader: string;
  uniforms: Record<string, THREE.IUniform>;
} {
  return {
    fragmentShader: THREE.ShaderLib.physical.fragmentShader,
    vertexShader: THREE.ShaderLib.physical.vertexShader,
    uniforms: {},
  };
}

function occurrences(text: string, needle: string): number {
  return text.split(needle).length - 1;
}

function expectRgbClose(actual: Rgb, expected: Rgb, tolerance: number): void {
  for (const i of [0, 1, 2] as const) {
    expect(Math.abs(actual[i] - expected[i])).toBeLessThanOrEqual(tolerance);
  }
}

afterEach(() => {
  setSunSpecularTint([1, 1, 1]);
});

describe("sunSpecularTintFor", () => {
  it("should give Lave's white sun a neutral tint", () => {
    // Arrange
    const lave = galaxyZero(7);

    // Act
    const tint = sunSpecularTintFor(
      sceneLightingFor(lave.sun_color, lave.ambient_level),
    );

    // Assert
    expect(lave.name).toBe("Lave");
    expectRgbClose(tint, [1, 1, 1], 1e-12);
  });

  it("should give Biramabi its specular over diffuse ratio per channel", () => {
    // Arrange: (0.446591, 0.821313, 0.875693) / (0.723296, 0.910657, 0.937846)
    const biramabi = galaxyZero(228);

    // Act
    const tint = sunSpecularTintFor(
      sceneLightingFor(biramabi.sun_color, biramabi.ambient_level),
    );

    // Assert
    expect(biramabi.name).toBe("Biramabi");
    expectRgbClose(tint, [0.61744, 0.90189, 0.93373], 1e-5);
  });

  it("should give a zero diffuse channel the neutral tint 1, never NaN", () => {
    // Act
    const tint = sunSpecularTintFor({
      sunDiffuse: [0, 0.5, 1],
      sunSpecular: [0.3, 0.25, 1],
      ambient: [0, 0, 0],
    });

    // Assert
    expect(tint).toEqual([1, 0.5, 1]);
  });
});

describe("applySpecularTintHook", () => {
  it("should install the one shared hook and one constant program key", () => {
    // Arrange
    const material = new THREE.MeshStandardMaterial();

    // Act
    applySpecularTintHook(material);

    // Assert
    expect(hasSpecularTintHook(material)).toBe(true);
    expect(material.customProgramCacheKey()).toBe("wegolite-specular-tint-v1");
  });

  it("should change nothing when applied twice", () => {
    // Arrange
    const material = new THREE.MeshStandardMaterial();
    applySpecularTintHook(material);
    const version = material.version;

    // Act
    applySpecularTintHook(material);

    // Assert
    expect(hasSpecularTintHook(material)).toBe(true);
    expect(material.customProgramCacheKey()).toBe("wegolite-specular-tint-v1");
    expect(material.version).toBe(version);
  });

  it("should refuse a material that already carries another hook", () => {
    // Arrange
    const material = new THREE.MeshStandardMaterial();
    material.onBeforeCompile = (): void => undefined;

    // Act / Assert
    expect(() => {
      applySpecularTintHook(material);
    }).toThrow(/already has an onBeforeCompile/);
  });
});

describe("the hook on Three's physical fragment", () => {
  it("should tint the direct specular line exactly once and share the uniform", () => {
    // Arrange
    const shader = physicalShader();
    const chunkBefore = THREE.ShaderChunk.lights_physical_pars_fragment;

    // Act
    specularTintOnBeforeCompile(shader);

    // Assert
    expect(occurrences(shader.fragmentShader, TINTED_SPECULAR)).toBe(1);
    expect(occurrences(shader.fragmentShader, DIRECT_SPECULAR)).toBe(0);
    expect(shader.fragmentShader).toContain("uniform vec3 uSunSpecularTint;");
    expect(shader.fragmentShader).not.toContain(
      "#include <lights_physical_pars_fragment>",
    );
    expect(shader.uniforms["uSunSpecularTint"]).toBe(SUN_SPECULAR_TINT);
    // The tone map and the colour-space encode stay, in that order.
    expect(BOTH_CHUNKS.test(shader.fragmentShader)).toBe(true);
    // No global chunk is mutated.
    expect(THREE.ShaderChunk.lights_physical_pars_fragment).toBe(chunkBefore);
    expect(occurrences(chunkBefore, DIRECT_SPECULAR)).toBe(1);
  });

  it("should throw by name, naming three 0.187.0, when the direct specular line moved", () => {
    // Arrange
    const moved = THREE.ShaderChunk.lights_physical_pars_fragment.replace(
      DIRECT_SPECULAR,
      "reflectedLight.directSpecular += irradiance * specularBRDF;",
    );

    // Act / Assert
    expect(() =>
      specularTintPatch(THREE.ShaderLib.physical.fragmentShader, moved),
    ).toThrow(
      /three's direct specular line moved; the specular tint hook needs updating.*three 0\.187\.0/,
    );
  });

  it("should copy a chunk holding replacement patterns ($&, $`, $', $$) as it is (code review IN-12)", () => {
    // Arrange: a future chunk with every String.replace substitution pattern.
    const patterns = "// $& $` $' $$";
    const chunk = `${THREE.ShaderChunk.lights_physical_pars_fragment}\n${patterns}`;

    // Act
    const patched = specularTintPatch(
      THREE.ShaderLib.physical.fragmentShader,
      chunk,
    );

    // Assert
    expect(occurrences(patched, patterns)).toBe(1);
    expect(occurrences(patched, TINTED_SPECULAR)).toBe(1);
  });

  it("should throw by name when the fragment has no physical lights chunk", () => {
    // Act / Assert
    expect(() =>
      specularTintPatch(
        THREE.ShaderLib.basic.fragmentShader,
        THREE.ShaderChunk.lights_physical_pars_fragment,
      ),
    ).toThrow(/lights_physical_pars_fragment/);
  });
});

describe("setSunSpecularTint", () => {
  it("should write the one shared uniform every hooked program reads", () => {
    // Act
    setSunSpecularTint([0.61744, 0.90189, 0.93373]);

    // Assert
    expect(SUN_SPECULAR_TINT.value.toArray()).toEqual([
      0.61744, 0.90189, 0.93373,
    ]);
  });
});

describe("no direct light but the sun reaches a hooked hull (S2 condition)", () => {
  // The hook tints every direct light's specular; it is right only while the
  // sun is the one direct light. The only light constructors in `src/` are the
  // scenes' one DirectionalLight and one AmbientLight (the scene tests count
  // them in the built scenes); a point, spot, area or hemisphere light, or a
  // light probe, anywhere in `src/` fails here first.
  it("should find no direct light constructor in src/ except the scenes' one sun", () => {
    // Arrange
    const lightConstructor =
      /new\s+(?:THREE\.)?(PointLight|SpotLight|RectAreaLight|HemisphereLight|DirectionalLight|LightProbe)\s*\(/g;
    const allowed = new Set([
      "src/render/system-scene.ts",
      "src/render/menu-scene.ts",
    ]);

    // Act
    const found: string[] = [];
    for (const path of listSrcFiles()) {
      const source = withoutComments(
        readFileSync(join(process.cwd(), path), "utf8"),
      );
      for (const match of source.matchAll(lightConstructor)) {
        found.push(
          `${path}:${String(lineOf(source, match.index))} ${match[1] ?? ""}`,
        );
      }
    }

    // Assert
    const stray = found.filter(
      (entry) =>
        !entry.endsWith(" DirectionalLight") ||
        !allowed.has(entry.replace(/:\d+ \w+$/, "")),
    );
    expect(stray).toEqual([]);
    expect(
      found.filter((entry) => entry.startsWith("src/render/system-scene.ts:")),
    ).toHaveLength(1);
  });
});
