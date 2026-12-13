// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The High graphics quality (PROJECT.md Key Decisions).
 *
 * Standard must stay the original render path: the same fragment source, the
 * same calibration and no atmosphere shell. High may only change the relief and
 * cloud octave `#define`s and the cloud cut, and add the shell; the surface
 * field (the continents) is shared by both levels.
 */

import { readFileSync } from "node:fs";

import * as THREE from "three";
import { describe, expect, it } from "vitest";

import type { System } from "../../src/content/types.js";
import {
  ATMOSPHERE_NAME,
  atmosphereCosThreshold,
  createAtmosphere,
} from "../../src/render/bodies/atmosphere.js";
import {
  PLANET_ALBEDO_FACTOR,
  createPlanet,
} from "../../src/render/bodies/planet.js";
import type { AssetCache } from "../../src/render/asset-cache.js";
import {
  CLOUD_OCTAVES,
  HIGH_CLOUD_OCTAVES,
  HIGH_NOISE_EVAL_BUDGET,
  HIGH_RELIEF_OCTAVES,
  NOISE_EVAL_BUDGET,
  RELIEF_OCTAVES,
  SURFACE_OCTAVES,
  calibrateClouds,
  fibonacciDirections,
  sampleCloud,
} from "../../src/render/planet-noise.js";
import {
  ATMOSPHERE_FRAGMENT_SHADER,
  ATMOSPHERE_FRESNEL_GAIN,
  ATMOSPHERE_LIGHT_RADIANCE,
  ATMOSPHERE_VERTEX_SHADER,
} from "../../src/render/shaders/atmosphere.glsl.js";
import {
  HIGH_CLOUD_RAMP,
  PLANET_FRAGMENT_SHADER,
  PLANET_LIGHT_RADIANCE,
  PLANET_PREEXPOSURE,
  STANDARD_DIFFUSE_FACTOR,
  highPlanetFragmentShader,
} from "../../src/render/shaders/planet.glsl.js";
import { createSystemScene } from "../../src/render/system-scene.js";
import { ATMOSPHERE_DEPTH } from "../../src/sim/world/atmosphere.js";
import { LayoutError } from "../../src/sim/world/layout.js";
import { laveFixture } from "../helpers/lave.js";

const { system, layout } = laveFixture();

/** Biramabi (`g0-s228`), read from the committed generated record. */
const biramabi: System = (() => {
  const systems = JSON.parse(
    readFileSync(
      new URL("../../src/content/generated/systems/g0.json", import.meta.url),
      "utf8",
    ),
  ) as System[];
  const found = systems.find((candidate) => candidate.id === "g0-s228");
  if (found === undefined) throw new Error("g0.json has no system g0-s228");
  return found;
})();

function planet(quality?: "standard" | "high", record: System = system) {
  return createPlanet(
    record,
    layout.planet.radius,
    layout.sunDir,
    layout.rotationSpeed,
    quality,
  );
}

function uniformVector(
  material: THREE.ShaderMaterial,
  name: string,
): [number, number, number] {
  const value: unknown = material.uniforms[name]?.value;
  if (!(value instanceof THREE.Vector3)) {
    throw new Error(`the material has no vec3 uniform "${name}"`);
  }
  return [value.x, value.y, value.z];
}

function expectTriple(
  actual: readonly [number, number, number],
  expected: readonly [number, number, number],
  tolerance: number,
): void {
  for (let channel = 0; channel < 3; channel += 1) {
    expect(
      Math.abs((actual[channel] ?? Number.NaN) - (expected[channel] ?? 0)),
    ).toBeLessThanOrEqual(tolerance);
  }
}

/** The fragment texts of both levels, Standard first. */
const LEVEL_TEXTS: ReadonlyArray<readonly [string, string]> = [
  ["standard", PLANET_FRAGMENT_SHADER],
  ["high {1, 1}", highPlanetFragmentShader({ relief: 1, cloud: 1 })],
  ["high {6, 6}", highPlanetFragmentShader({ relief: 6, cloud: 6 })],
];

/**
 * The lighting statements of a fragment text: each `color *=` statement read
 * to its terminating `;` over the whole text (High's spans two lines), kept
 * when it names `dayLight` or `uAmbientColour`.
 */
function lightingStatements(text: string): RegExpMatchArray[] {
  return [...text.matchAll(/color \*=[^;]*;/g)].filter((match) =>
    /dayLight|uAmbientColour/.test(match[0]),
  );
}

/** The `u[A-Z]` identifiers a fragment uses that no `uniform` line declares. */
function undeclaredUniforms(text: string): string[] {
  const declared = new Set(
    [...text.matchAll(/^\s*uniform\s+\w+\s+(\w+)\s*;/gm)].map(
      (match) => match[1],
    ),
  );
  const used = new Set(
    text
      .split("\n")
      .filter((line) => !/^\s*uniform\b/.test(line))
      .flatMap((line) => line.match(/\bu[A-Z]\w*/g) ?? []),
  );
  return [...used].filter((name) => !declared.has(name)).sort();
}

/** The macros among `names` a fragment uses without a `#define` of its own. */
function undefinedMacros(text: string, names: readonly string[]): string[] {
  return names.filter((name) => {
    const used = text
      .split("\n")
      .some((line) => line.includes(name) && !line.startsWith("#define"));
    const defined = new RegExp(`^#define ${name} `, "m").test(text);
    return used && !defined;
  });
}

/** The planet's Oolite light macros, checked wherever a text uses them. */
const PLANET_MACROS = [
  "PLANET_LIGHT_RADIANCE",
  "PLANET_PREEXPOSURE",
  "STANDARD_DIFFUSE_FACTOR",
] as const;

/** Standard's lighting statement (Oolite's terms at the sub-solar value). */
const STANDARD_LIGHTING_TEXT =
  "  color *= (dayLight * STANDARD_DIFFUSE_FACTOR * uSunDiffuse * PLANET_LIGHT_RADIANCE + uAmbientTint * uAmbientColour) * PLANET_PREEXPOSURE;";

/** Biramabi's authored air colour, raw (`airColorAsVector`). */
const BIRAMABI_AIR: readonly [number, number, number] = [
  0.509579, 0.553474, 0.878027,
];

function define(source: string, name: string): number {
  const matches = [
    ...source.matchAll(new RegExp(`^#define ${name} (\\d+)$`, "gm")),
  ];
  expect(matches).toHaveLength(1);
  return Number(matches[0]?.[1]);
}

function uniformNumber(material: THREE.ShaderMaterial, name: string): number {
  const value: unknown = material.uniforms[name]?.value;
  if (typeof value !== "number") {
    throw new Error(`the material has no numeric uniform "${name}"`);
  }
  return value;
}

function countDisposals(resource: {
  addEventListener(type: "dispose", listener: () => void): void;
}): () => number {
  let count = 0;
  resource.addEventListener("dispose", () => {
    count += 1;
  });
  return () => count;
}

describe("Standard quality is the original planet", () => {
  it("uses the unmodified fragment source by default and when named", () => {
    expect(planet().material.fragmentShader).toBe(PLANET_FRAGMENT_SHADER);
    expect(planet("standard").material.fragmentShader).toBe(
      PLANET_FRAGMENT_SHADER,
    );
  });

  it("builds no atmosphere shell", () => {
    const body = planet("standard");
    expect(body.atmosphere).toBeUndefined();
    expect(body.mesh.children).toHaveLength(0);
  });

  it("keeps the Standard cloud calibration when no octave count is given", () => {
    const seed = uniformNumber(planet().material, "uSeed");
    expect(calibrateClouds(seed, system.cloud_fraction)).toEqual(
      calibrateClouds(seed, system.cloud_fraction, CLOUD_OCTAVES),
    );
  });
});

describe("the High planet shader variant", () => {
  const high = planet("high").material.fragmentShader;

  it("changes only the octave defines, the cloud cut, the lighting and the rim", () => {
    expect(define(high, "SURFACE_OCTAVES")).toBe(SURFACE_OCTAVES);
    expect(define(high, "RELIEF_OCTAVES")).toBe(HIGH_RELIEF_OCTAVES);
    expect(define(high, "CLOUD_OCTAVES")).toBe(HIGH_CLOUD_OCTAVES);

    // Everything Standard has, High has too, except the two define lines and
    // the five lines of the narrow smoothstep cloud cut, the lighting line and
    // the air rim line.
    const highLines = new Set(high.split("\n"));
    const dropped = PLANET_FRAGMENT_SHADER.split("\n").filter(
      (line) => !highLines.has(line),
    );
    expect(dropped).toEqual([
      "#define RELIEF_OCTAVES 1",
      "#define CLOUD_OCTAVES 1",
      "  float cloud = smoothstep(",
      "    uCloudThreshold - 0.02,",
      "    uCloudThreshold + 0.02,",
      "    cloudField",
      "  ) * uCloudAlpha;",
      STANDARD_LIGHTING_TEXT,
      "  color += uAirColor * rim * uAirDensity * lit;",
    ]);
    // Oolite's diffuse term sits under the terminator factor, with the sun's
    // diffuse colour, Oolite's radiance and its pre-exposure.
    expect(high).toContain(
      "dayLight * diffuse * uSunDiffuse * PLANET_LIGHT_RADIANCE",
    );
    expect(high).not.toContain("HIGH_SUN_GAIN");
    expect(high).not.toContain("HIGH_ALBEDO");
    expect(high).toContain("uniform mat4 modelMatrix;");
    expect(PLANET_FRAGMENT_SHADER).not.toContain("uniform mat4 modelMatrix;");
    expect(high).toContain(
      `#define HIGH_CLOUD_RAMP ${HIGH_CLOUD_RAMP.toFixed(4)}`,
    );
    // Oolite's CloudMix: AIR_ALPHA 0.05 to CLOUD_ALPHA 2.0, clamped to 1.
    expect(high).toContain("min(mix(0.05, 2.0, cloudRamp), 1.0) * uCloudAlpha");
    // The surface and relief code is untouched: the same noise call sites.
    const calls = (source: string): number =>
      (source.match(/\b(?:fbm|fbmSurface)\s*\(/g) ?? []).length;
    expect(calls(high)).toBe(calls(PLANET_FRAGMENT_SHADER));
  });

  it("has more detail than Standard and a derived evaluation count", () => {
    expect(HIGH_RELIEF_OCTAVES).toBeGreaterThan(RELIEF_OCTAVES);
    expect(HIGH_CLOUD_OCTAVES).toBeGreaterThan(CLOUD_OCTAVES);
    expect(HIGH_NOISE_EVAL_BUDGET).toBe(
      define(high, "SURFACE_OCTAVES") +
        2 * define(high, "RELIEF_OCTAVES") +
        define(high, "CLOUD_OCTAVES"),
    );
    expect(HIGH_NOISE_EVAL_BUDGET).toBeGreaterThan(NOISE_EVAL_BUDGET);
  });

  it("rejects an octave count the fbm loop bound would truncate", () => {
    expect(() => highPlanetFragmentShader({ relief: 7, cloud: 1 })).toThrow(
      RangeError,
    );
    expect(() => highPlanetFragmentShader({ relief: 1, cloud: 0 })).toThrow(
      RangeError,
    );
    expect(() => highPlanetFragmentShader({ relief: 1.5, cloud: 1 })).toThrow(
      RangeError,
    );
  });

  it("keeps the surface calibration, so the continents do not move", () => {
    const standard = planet("standard").material;
    const material = planet("high").material;
    for (const name of [
      "uSeed",
      "uNoiseLo",
      "uNoiseScale",
      "uSeaBias",
      "uPoleValue",
      "uPolarCap",
      "uMixHi",
      "uReliefScale",
    ]) {
      expect(uniformNumber(material, name)).toBe(uniformNumber(standard, name));
    }
  });

  it("recalibrates the cloud threshold so the opaque share matches cloud_fraction", () => {
    const material = planet("high").material;
    const seed = uniformNumber(material, "uSeed");
    const lo = uniformNumber(material, "uCloudNoiseLo");
    const scale = uniformNumber(material, "uCloudNoiseScale");
    const threshold = uniformNumber(material, "uCloudThreshold");

    expect({ noiseLo: lo, noiseScale: scale, threshold }).toEqual(
      calibrateClouds(seed, system.cloud_fraction, HIGH_CLOUD_OCTAVES),
    );

    const directions = fibonacciDirections();
    let covered = 0;
    for (const direction of directions) {
      const raw = sampleCloud(direction, seed, HIGH_CLOUD_OCTAVES);
      const field = Math.min(Math.max((raw - lo) * scale, 0), 1);
      if (field > threshold) covered += 1;
    }
    expect(covered / directions.length).toBeCloseTo(system.cloud_fraction, 2);
  });
});

describe("the planet lit by Oolite's terms (WORLD-25)", () => {
  it("defines Oolite's radiance and pre-exposure in the text both levels compile", () => {
    expect(PLANET_LIGHT_RADIANCE).toBe(3.75);
    expect(PLANET_PREEXPOSURE).toBe(2.484);
    for (const [, text] of LEVEL_TEXTS) {
      // oolite-default-planet.fragment:32-33.
      expect(text).toContain("#define PLANET_LIGHT_RADIANCE 3.75\n");
      expect(text).toContain("#define PLANET_PREEXPOSURE 2.484\n");
    }
    const high = highPlanetFragmentShader({ relief: 1, cloud: 1 });
    expect(high).toContain(
      "color *= (dayLight * diffuse * uSunDiffuse * PLANET_LIGHT_RADIANCE\n    + uAmbientTint * uAmbientColour) * PLANET_PREEXPOSURE;",
    );
  });

  it("applies Oolite's ALBEDO_FACTOR 0.7 to the stored colours", () => {
    expect(PLANET_ALBEDO_FACTOR).toBe(0.7);
    for (const quality of ["standard", "high"] as const) {
      const material = planet(quality).material;
      // Lave's cloud: 0.7 x (0.8, 0.8, 0.8), raw, never decoded.
      expectTriple(
        uniformVector(material, "uCloudColor"),
        [0.56, 0.56, 0.56],
        1e-9,
      );
      // Lave's land: the sRGB decode of 0.7 x (0.36, 0.58882, 0.120234),
      // ((0.252 + 0.055) / 1.055)^2.4 = 0.051680 and so on.
      expectTriple(
        uniformVector(material, "uLandColor"),
        [0.05168, 0.141561, 0.007739],
        1e-6,
      );
    }
  });

  it("takes the ships' sun diffuse and ambient colour for Lave and Biramabi", () => {
    // Hand values of plan 22.3-10 (sceneLightingFor of the compiled records).
    const cases = [
      [system, [1, 1, 1], [0.025, 0.025, 0.025]],
      [
        biramabi,
        [0.723296, 0.910657, 0.937846],
        [0.015897, 0.021836, 0.022776],
      ],
    ] as const;
    for (const [record, sunDiffuse, ambient] of cases) {
      for (const quality of ["standard", "high"] as const) {
        const material = planet(quality, record).material;
        expectTriple(uniformVector(material, "uSunDiffuse"), sunDiffuse, 1e-6);
        expectTriple(uniformVector(material, "uAmbientColour"), ambient, 1e-6);
        expect(material.uniforms["uAmbient"]).toBeUndefined();
      }
    }
  });

  it("lights the clouds by Oolite's terminator smoothstep alone", () => {
    const mix =
      "mix(litGround, cloudColor * smoothstep(0.0, 0.2, ndotl), cloud)";
    for (const [, text] of LEVEL_TEXTS) {
      expect(text).toContain(`  color = ${mix};`);
      const cloudTerm = /vec3 cloudColor = [^;]*;/.exec(text)?.[0];
      expect(cloudTerm).toBeDefined();
      for (const term of [cloudTerm ?? "", mix]) {
        for (const light of [
          "uSunDiffuse",
          "PLANET_LIGHT_RADIANCE",
          "PLANET_PREEXPOSURE",
          "uAmbientColour",
        ]) {
          expect(term).not.toContain(light);
        }
      }
    }
  });

  it("mixes the cloud after lighting at both levels", () => {
    for (const [label, text] of LEVEL_TEXTS) {
      const statements = lightingStatements(text);
      expect(statements.length, label).toBeGreaterThanOrEqual(1);
      const cloudMix = text.indexOf("mix(litGround,");
      expect(cloudMix, label).toBeGreaterThan(0);
      for (const statement of statements) {
        expect(
          (statement.index ?? Number.POSITIVE_INFINITY) + statement[0].length,
          label,
        ).toBeLessThan(cloudMix);
      }
    }
    // Positive control: a text with the mix before the lighting is caught.
    const swapped = PLANET_FRAGMENT_SHADER.replace(
      "vec3 color = ground;",
      "vec3 color = ground;\n  vec3 early = mix(litGround, ground, 0.5);",
    );
    const early = swapped.indexOf("mix(litGround,");
    expect(
      lightingStatements(swapped).some(
        (statement) => (statement.index ?? 0) > early,
      ),
    ).toBe(true);
  });

  it("enters the cloud alpha into the cloud mix exactly once", () => {
    for (const [label, text] of LEVEL_TEXTS) {
      const uses = text
        .split("\n")
        .filter((line) => !/^\s*uniform\b/.test(line))
        .join("\n")
        .match(/\buCloudAlpha\b/g);
      expect(uses, label).toHaveLength(1);
      expect(/float cloud = [^;]*\* uCloudAlpha;/.test(text), label).toBe(true);
      expect(text, label).not.toMatch(/\bcloud \*=/);
      expect(text, label).toMatch(/color = mix\(litGround, [^;]*, cloud\);/);
    }
  });

  it("declares every uniform and defines every planet macro each level uses", () => {
    for (const [label, text] of LEVEL_TEXTS.slice(0, 2)) {
      expect(undeclaredUniforms(text), label).toEqual([]);
      expect(undefinedMacros(text, PLANET_MACROS), label).toEqual([]);
    }
    // Every macro is used by Standard or High, so the check is not vacuous.
    const high = highPlanetFragmentShader({ relief: 1, cloud: 1 });
    for (const name of PLANET_MACROS) {
      const usedSomewhere = [PLANET_FRAGMENT_SHADER, high].some((text) =>
        text
          .split("\n")
          .some((line) => line.includes(name) && !line.startsWith("#define")),
      );
      expect(usedSomewhere, name).toBe(true);
    }
    // Positive controls: a removed uniform still read, and a macro used
    // without its define, are both reported.
    expect(
      undeclaredUniforms(
        PLANET_FRAGMENT_SHADER.replace(
          "vec3 color = ground;",
          "vec3 color = ground * uAmbient;",
        ),
      ),
    ).toEqual(["uAmbient"]);
    expect(
      undefinedMacros(
        high.replace(/^#define PLANET_PREEXPOSURE .*$/m, ""),
        PLANET_MACROS,
      ),
    ).toEqual(["PLANET_PREEXPOSURE"]);
  });

  it("leaves the snow white of the peaks and the snowline unscaled", () => {
    // OOPlanetTextureGenerator.m:646, 673-675: Oolite's `white` takes no
    // ALBEDO_FACTOR.
    for (const [, text] of LEVEL_TEXTS) {
      expect(text).toContain("    ground = vec3(1.0);");
      expect(text).toContain("      uPolarLandColor,\n      vec3(1.0),");
    }
  });

  it("brightens the lit side: High's sub-solar multiplier is above the removed one", () => {
    // Oren-Nayar A at gloss 0.2 is the sub-solar diffuse term (ndotl = ndotv = 1).
    const after = 0.6701 * PLANET_LIGHT_RADIANCE * PLANET_PREEXPOSURE;
    expect(after).toBeCloseTo(6.242, 3);
    // The removed High multiplier: the former 0.7 albedo after the decode, A,
    // and the former stand-in sun gain 1.9.
    const before = 0.7 * 0.6701 * 1.9;
    expect(before).toBeCloseTo(0.891, 3);
    // The albedo factor on the encoded colour costs at most 0.7^2.4 in linear
    // light; even then the lit ground's radiance is at least 2.6 times before.
    expect((after * 0.7 ** 2.4) / before).toBeGreaterThan(2.6);
  });
});

describe("the High atmosphere shell", () => {
  it("is a child of the planet mesh, named and just above the surface", () => {
    const body = planet("high");
    const shell = body.atmosphere;
    expect(shell).toBeDefined();
    if (shell === undefined) return;
    expect(shell.name).toBe(ATMOSPHERE_NAME);
    expect(shell.parent).toBe(body.mesh);
    // Oolite's ATMOSPHERE_DEPTH.
    expect(ATMOSPHERE_DEPTH).toBe(500);
    expect(shell.geometry.parameters.radius).toBe(
      layout.planet.radius + ATMOSPHERE_DEPTH,
    );
    // The faceted shell must clear the planet sphere everywhere: its lowest
    // point is a face centre, one half segment angle off a vertex.
    const { widthSegments, heightSegments } = shell.geometry.parameters;
    const lowest =
      (layout.planet.radius + ATMOSPHERE_DEPTH) *
      Math.cos(Math.PI / widthSegments) *
      Math.cos(Math.PI / (2 * heightSegments));
    expect(lowest).toBeGreaterThan(layout.planet.radius);
  });

  it("is alpha-blended, depth-tested and never writes depth", () => {
    const material = createAtmosphere(
      system,
      layout.planet.radius,
      layout.sunDir,
    ).material;
    expect(material.transparent).toBe(true);
    // Rule P: the opacity is in RGB before the tone map, so the blend is
    // ONE, ONE_MINUS_SRC_ALPHA (premultiplied), never Three's normal blend.
    expect(material.blending).toBe(THREE.CustomBlending);
    expect(material.blendSrc).toBe(THREE.OneFactor);
    expect(material.blendDst).toBe(THREE.OneMinusSrcAlphaFactor);
    expect(material.blendEquation).toBe(THREE.AddEquation);
    expect(material.depthTest).toBe(true);
    expect(material.depthWrite).toBe(false);
    expect(material.side).toBe(THREE.FrontSide);
  });

  it("carries the authored air values and the world sun direction", () => {
    const material = createAtmosphere(
      system,
      layout.planet.radius,
      layout.sunDir,
    ).material;
    const shellRadius = layout.planet.radius + ATMOSPHERE_DEPTH;
    expect(uniformNumber(material, "uShellRadius")).toBe(shellRadius);
    expect(uniformNumber(material, "uAirDensity")).toBe(system.air_density);
    expect(uniformNumber(material, "uAirColorMixRatio")).toBe(
      system.air_color_mix_ratio,
    );
    expect(uniformNumber(material, "uCosThreshold")).toBe(
      atmosphereCosThreshold(shellRadius),
    );
    // Oolite: exponent 3 above a 40 km radius, 5 below.
    expect(uniformNumber(material, "uRimExponent")).toBe(3);
    const sun = material.uniforms["uSunDir"]?.value as THREE.Vector3;
    expect([sun.x, sun.y, sun.z]).toEqual([
      layout.sunDir.x,
      layout.sunDir.y,
      layout.sunDir.z,
    ]);
  });

  it("derives Oolite's rim threshold and keeps it away from zero", () => {
    // -1.333333e-6 * radius + 0.21333333: 0.17 at 32.5 km, 0.13 at 62.5 km.
    expect(atmosphereCosThreshold(32_500)).toBeCloseTo(0.17, 3);
    expect(atmosphereCosThreshold(62_500)).toBeCloseTo(0.13, 3);
    expect(atmosphereCosThreshold(1e9)).toBe(0.05);
    expect(atmosphereCosThreshold(0)).toBeCloseTo(0.2133, 3);
  });

  it("writes logarithmic depth and the output colour contract", () => {
    for (const chunk of [
      "#include <logdepthbuf_pars_vertex>",
      "#include <logdepthbuf_vertex>",
    ]) {
      expect(ATMOSPHERE_VERTEX_SHADER).toContain(chunk);
    }
    for (const chunk of [
      "#include <logdepthbuf_pars_fragment>",
      "#include <logdepthbuf_fragment>",
      "#include <tonemapping_fragment>",
      "#include <colorspace_fragment>",
    ]) {
      expect(ATMOSPHERE_FRAGMENT_SHADER).toContain(chunk);
    }
    // The haze is analytic and evaluates no noise.
    expect(ATMOSPHERE_FRAGMENT_SHADER).not.toContain("valueNoise");
  });

  it("rejects a non-positive planet radius", () => {
    expect(() => createAtmosphere(system, 0, layout.sunDir)).toThrow(
      LayoutError,
    );
    expect(() => createAtmosphere(system, Number.NaN, layout.sunDir)).toThrow(
      LayoutError,
    );
  });

  it("is disposed with the planet when a scene build is torn down", () => {
    const body = planet("high");
    const shell = body.atmosphere;
    expect(shell).toBeDefined();
    if (shell === undefined) return;
    const geometryDisposals = countDisposals(shell.geometry);
    const materialDisposals = countDisposals(shell.material);

    // The sun factory fails after the planet is built, so the scene disposes
    // what it already owns; the asset cache is never reached.
    const unusedAssets = {} as AssetCache;
    expect(() =>
      createSystemScene(
        layout,
        unusedAssets,
        system,
        {
          planet: () => body,
          sun: () => {
            throw new Error("sun build failed");
          },
        },
        "high",
      ),
    ).toThrow("sun build failed");

    expect(geometryDisposals()).toBe(1);
    expect(materialDisposals()).toBe(1);
  });
});

describe("Standard's planet and the atmosphere on Oolite's lighting", () => {
  it("lights Standard by Oolite's terms at High's sub-solar diffuse value", () => {
    expect(PLANET_FRAGMENT_SHADER).toContain(`${STANDARD_LIGHTING_TEXT}\n`);
    for (const [label, text] of LEVEL_TEXTS) {
      expect(text, label).toContain("#define STANDARD_DIFFUSE_FACTOR 0.6701\n");
    }
  });

  it("makes Standard's factor High's Oren-Nayar term with the view along the light", () => {
    expect(STANDARD_DIFFUSE_FACTOR).toBe(0.6701);
    // Oolite's diffuseOrenNayar (oolite-default-planet.fragment:153-164) at
    // gloss max(SPECULAR_FACTOR * 0.64, 0.2) = 0.2: roughness 0.8, sigma^2
    // 0.64, A = 1 - 0.5 x 0.64 / (0.64 + 0.33 + 1e-6) = 0.670103.
    const sigma2 = 0.8 * 0.8;
    const a = 1 - 0.5 * (sigma2 / (sigma2 + 0.33 + 0.000001));
    expect(a).toBeCloseTo(STANDARD_DIFFUSE_FACTOR, 4);
    // With ndotl = ndotv = 1 the view lies along the light: gamma and the
    // sine product are 0, so the term is max(0, ndotl) x A = A.
    const ndotl = 1;
    const ndotv = 1;
    const b = (0.45 * sigma2) / (sigma2 + 0.09 + 0.00001);
    const sine = Math.sqrt(Math.max((1 - ndotv ** 2) * (1 - ndotl ** 2), 0));
    const term =
      Math.max(0, ndotl) * (a + (b * 0 * sine) / Math.max(ndotl, ndotv));
    expect(term).toBeCloseTo(STANDARD_DIFFUSE_FACTOR, 4);
    // High's shader carries the same A.
    expect(highPlanetFragmentShader({ relief: 1, cloud: 1 })).toContain(
      "0.6701 + 0.3945",
    );
  });

  it("uploads the air colour raw to Standard's rim and the atmosphere", () => {
    const planetAir = uniformVector(
      planet("standard", biramabi).material,
      "uAirColor",
    );
    const shellAir = uniformVector(
      createAtmosphere(biramabi, layout.planet.radius, layout.sunDir).material,
      "uAirColor",
    );
    for (const air of [planetAir, shellAir]) {
      expectTriple(air, BIRAMABI_AIR, 1e-9);
      // Negative control: the sRGB decode made it (0.223, 0.267, 0.745).
      expect(air[0]).not.toBeCloseTo(0.223, 2);
    }
  });

  it("lights the atmosphere by the ships' sun diffuse and ambient colour", () => {
    const cases = [
      [system, [1, 1, 1], [0.025, 0.025, 0.025]],
      [
        biramabi,
        [0.723296, 0.910657, 0.937846],
        [0.015897, 0.021836, 0.022776],
      ],
    ] as const;
    for (const [record, sunDiffuse, ambient] of cases) {
      const material = createAtmosphere(
        record,
        layout.planet.radius,
        layout.sunDir,
      ).material;
      expectTriple(uniformVector(material, "uSunDiffuse"), sunDiffuse, 1e-6);
      expectTriple(uniformVector(material, "uAmbientColour"), ambient, 1e-6);
      expect(material.uniforms["uAmbient"]).toBeUndefined();
      expect(material.uniforms["uBrightness"]).toBeUndefined();
    }
    expect(undeclaredUniforms(ATMOSPHERE_FRAGMENT_SHADER)).toEqual([]);
  });

  it("uses Oolite's atmosphere constants: radiance 1.035 and the sqrt(3) fresnel gain", () => {
    // oolite-default-atmosphere.fragment:27.
    expect(ATMOSPHERE_LIGHT_RADIANCE).toBe(1.035);
    // :70, 84-86: fresnel is the grey vec3(f), so
    // dot(normalize(vec3(f)), vec3(NdotL)) = 3 f NdotL / (sqrt(3) f) = sqrt(3) NdotL.
    expect(ATMOSPHERE_FRESNEL_GAIN).toBeCloseTo(1.7320508, 7);
    // The shader's literal define is the exported constant's own text.
    expect(ATMOSPHERE_FRESNEL_GAIN).toBe(Math.sqrt(3));
    expect(ATMOSPHERE_FRAGMENT_SHADER).toContain(
      "#define ATMOSPHERE_LIGHT_RADIANCE 1.035\n",
    );
    expect(ATMOSPHERE_FRAGMENT_SHADER).toContain(
      `#define ATMOSPHERE_FRESNEL_GAIN ${String(Math.sqrt(3))}\n`,
    );
    expect(ATMOSPHERE_FRAGMENT_SHADER).toContain(
      "#define ATMOSPHERE_PREEXPOSURE 1.0\n",
    );
    expect(ATMOSPHERE_FRAGMENT_SHADER).toContain(
      "vec3 color = uSunDiffuse * ATMOSPHERE_LIGHT_RADIANCE * vec3(0.85, 0.85, 1.0);",
    );
    expect(ATMOSPHERE_FRAGMENT_SHADER).toContain(
      "  color += uAmbientColour * NdotL;\n  color *= ATMOSPHERE_PREEXPOSURE;",
    );
    expect(ATMOSPHERE_FRAGMENT_SHADER).not.toContain("uBrightness");
  });

  it("keeps Oolite's quadratic sun term in the atmosphere", () => {
    // oolite-default-atmosphere.fragment:84-86: the colour is multiplied by a
    // mix of itself, so the sun colour enters squared; a tidy-up that
    // linearises it fails here.
    expect(ATMOSPHERE_FRAGMENT_SHADER).toContain(
      "  color *= mix(color, uAirColor, uAirColorMixRatio)\n    * ATMOSPHERE_FRESNEL_GAIN * NdotL;",
    );
  });

  it("writes the atmosphere's opacity into RGB before the tone map (rule P)", () => {
    const write = ATMOSPHERE_FRAGMENT_SHADER.indexOf(
      "gl_FragColor = vec4(color * opacity, opacity);",
    );
    expect(write).toBeGreaterThan(0);
    expect(
      ATMOSPHERE_FRAGMENT_SHADER.indexOf("#include <tonemapping_fragment>"),
    ).toBeGreaterThan(write);
    expect(ATMOSPHERE_FRAGMENT_SHADER).not.toContain(
      "gl_FragColor = vec4(color, opacity);",
    );
  });
});
