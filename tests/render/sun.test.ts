// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The sun disc and corona on the output contract (Phase 22.3 plan 08,
 * WORLD-22): Oolite's disc colour, its corona ring table at the time means,
 * the drawn mesh and its two materials (Phase 28 plan 03, WORLD-29), and the
 * comparison with the Oolite capture of plan 22.3-01
 * (`tests/fixtures/oolite-reference/scene-colour.json`).
 *
 * Hand values come from plan 22.3-08's interfaces block, derived from
 * `OOSunEntity.m` and `OOColor.m` at 7437f22 on the compiled `sun_color`,
 * `corona_flare` and `corona_hues`; none is re-pinned from a run of this code.
 */

import { readFileSync } from "node:fs";

import fc from "fast-check";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import { SystemSchema } from "../../src/content/schemas/system.js";
import type { System } from "../../src/content/types.js";
import {
  CORONA_BAND_FRAGMENT_SHADER,
  CORONA_BAND_VERTEX_SHADER,
  SUN_BRIGHTNESS_FACTOR,
  createSun,
  sunDiscColour,
  sunOuterCoronaColour,
} from "../../src/render/bodies/sun.js";
import type { SunBody } from "../../src/render/bodies/sun.js";
import {
  CORONA_ACTIVITY,
  CORONA_RING_ALPHAS,
  CORONA_SAMPLES,
  CORONA_SEGMENTS,
  SUN_CORONA_ALPHA_FACTOR,
  coronaRanrotSeed,
  coronaWidth,
  createCoronaArrays,
  createCoronaShimmer,
  writeCoronaArrays,
} from "../../src/render/bodies/sun-corona.js";
import type {
  CoronaInput,
  CoronaShimmer,
} from "../../src/render/bodies/sun-corona.js";
import {
  DITHER_MEAN_LEVELS,
  observedLevel,
  ooliteAcesFilm,
  ooliteEncode,
  ooliteLevelOfHdr,
} from "../../src/render/oolite-output.js";
import type { Rgb } from "../../src/render/lighting.js";
import { createRanrot } from "../../src/sim/economy/ranrot.js";
import { coronaProfile, greenClamp } from "../helpers/corona-profile.js";
import {
  TIME_MEAN_FRAMES,
  coronaArraysProfile,
  coronaArraysTimeMeanProfile,
  coronaFramesWithoutHueOffset,
  drawnCoronaRings,
  productionCoronaFrames,
  ringRadiusOfTangent,
} from "../helpers/sun-close.js";

// Fixtures

const galaxy0: System[] = z
  .array(SystemSchema)
  .parse(
    JSON.parse(
      readFileSync(
        new URL("../../src/content/generated/systems/g0.json", import.meta.url),
        "utf8",
      ),
    ),
  );

function systemById(index: number): System {
  const id = `g0-s${String(index)}`;
  const system = galaxy0.find((candidate) => candidate.id === id);
  if (system === undefined) throw new Error(`no system ${id} in galaxy 0`);
  return system;
}

/** The four measured systems of plan 22.3-01, by their galaxy-0 ids. */
const MEASURED = {
  lave: systemById(7),
  oresri: systemById(43),
  isence: systemById(35),
  biramabi: systemById(228),
} as const;
type MeasuredKey = keyof typeof MEASURED;
const MEASURED_KEYS = Object.keys(MEASURED) as MeasuredKey[];

const Measured = z.string().transform(Number);
const MeasuredRgb = z.tuple([Measured, Measured, Measured]);
const capture = z
  .looseObject({
    source: z.looseObject({
      bloomDefault: z.enum(["on", "off"]),
      window: z
        .string()
        .regex(/^\d+x\d+$/)
        .transform((size) => size.split("x").map(Number))
        .pipe(z.tuple([z.number().positive(), z.number().positive()])),
      sessions: z.array(
        z.looseObject({
          system: z.string(),
          fovValue: Measured,
          sunClose: z
            .array(
              z.looseObject({
                pass: z.string(),
                sunDistanceRadii: Measured,
                projectedCentre: z.tuple([Measured, Measured]),
              }),
            )
            .optional(),
        }),
      ),
    }),
    scene: z.array(
      z.looseObject({
        system: z.string(),
        point: z.string(),
        bloom: z.enum(["on", "off"]),
        mean: MeasuredRgb,
      }),
    ),
    coronaProfile: z.array(
      z.looseObject({
        system: z.string(),
        pass: z.string(),
        bloom: z.enum(["on", "off"]),
        ring: z.string(),
        radiusPx: Measured,
        radiusSun: Measured,
        rect: z.tuple([Measured, Measured, Measured, Measured]),
        mean: MeasuredRgb,
        sd: MeasuredRgb,
      }),
    ),
  })
  .parse(
    JSON.parse(
      readFileSync(
        new URL(
          "../fixtures/oolite-reference/scene-colour.json",
          import.meta.url,
        ),
        "utf8",
      ),
    ),
  );

function scenePoint(system: MeasuredKey, point: string): Rgb {
  const record = capture.scene.find(
    (candidate) =>
      candidate.system === system &&
      candidate.point === point &&
      candidate.bloom === "off",
  );
  if (record === undefined) {
    throw new Error(`the capture has no bloom-off ${point} in ${system}`);
  }
  return record.mean;
}

const MATERIAL_SCALE = SUN_BRIGHTNESS_FACTOR * SUN_CORONA_ALPHA_FACTOR;

function scaled(rgb: Rgb, factor: number): Rgb {
  return [rgb[0] * factor, rgb[1] * factor, rgb[2] * factor];
}

function expectRgbCloseTo(actual: Rgb, expected: Rgb, digits: number): void {
  expect(actual[0]).toBeCloseTo(expected[0], digits);
  expect(actual[1]).toBeCloseTo(expected[1], digits);
  expect(actual[2]).toBeCloseTo(expected[2], digits);
}

/** The radius of every sun built here, in metres. */
const SUN_RADIUS = 1000;

function sunOf(system: System): SunBody {
  return createSun(system, SUN_RADIUS, system.sun_color);
}

/** The disc's and the bands' materials, in the order of the draw groups. */
function materialsOf(body: SunBody): {
  disc: THREE.MeshBasicMaterial;
  bands: THREE.ShaderMaterial;
} {
  const [disc, bands] = [body.sun.material].flat();
  if (!(disc instanceof THREE.MeshBasicMaterial)) {
    throw new Error("the disc is not drawn by a MeshBasicMaterial");
  }
  if (!(bands instanceof THREE.ShaderMaterial)) {
    throw new Error("the corona bands are not drawn by a ShaderMaterial");
  }
  return { disc, bands };
}

/** A camera at the origin, where this renderer keeps it (`sync.ts`). */
function cameraAtOrigin(): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 1, 1e7);
  camera.updateMatrixWorld();
  return camera;
}

/** The system's sun after one update, `distanceRadii` sun radii ahead of the eye. */
function sunSeenFrom(system: System, distanceRadii: number): SunBody {
  const body = sunOf(system);
  body.sun.position.set(0, 0, -distanceRadii * SUN_RADIUS);
  body.update(0, cameraAtOrigin());
  return body;
}

/** The system's corona with the noise at its mean and no hue offset. */
function meanCoronaInput(system: System): CoronaInput {
  return {
    sunRadius: SUN_RADIUS,
    coronaFlare: system.corona_flare,
    discColour: sunDiscColour(system.sun_color),
    outerCoronaColour: sunOuterCoronaColour(system.sun_color),
    blending: Math.min(1, Math.max(0, system.corona_hues)),
    rvalue: new Float32Array(CORONA_SAMPLES).fill(0.5),
    stage: 0,
  };
}

/** The system's shimmer, seeded and drawn as `createSun` draws its own. */
function shimmerOf(system: System): CoronaShimmer {
  return createCoronaShimmer({
    random: createRanrot(coronaRanrotSeed(system.random_seed)),
    coronaShimmer: system.corona_shimmer,
    coronaHues: system.corona_hues,
  });
}

describe("sunDiscColour: Oolite's disc colour times 80 (OOSunEntity.m:103-110, 133)", () => {
  it("is white times 80 for Lave", () => {
    expectRgbCloseTo(sunDiscColour(MEASURED.lave.sun_color), [80, 80, 80], 4);
  });

  it("keeps OOColor's hue epsilon for Biramabi", () => {
    expectRgbCloseTo(
      sunDiscColour(MEASURED.biramabi.sun_color),
      [50.59918, 76.26809, 80.0],
      4,
    );
  });

  it("turns a non-finite component into the neutral white instead of NaN", () => {
    const disc = sunDiscColour([Number.NaN, 1, 1, 1]);
    expect(disc.every(Number.isFinite)).toBe(true);
    expectRgbCloseTo(disc, [80, 80, 80], 4);
  });
});

describe("sunOuterCoronaColour: the hue offset of Oolite's outer corona (OOSunEntity.m:83, 114-118)", () => {
  /** Hue in degrees, saturation and brightness of a colour that is not grey. */
  function hsbOf([r, g, b]: Rgb): readonly [number, number, number] {
    const max = Math.max(r, g, b);
    const chroma = max - Math.min(r, g, b);
    const sextant =
      max === r
        ? (g - b) / chroma + (g < b ? 6 : 0)
        : max === g
          ? (b - r) / chroma + 2
          : (r - g) / chroma + 4;
    return [60 * sextant, chroma / max, max];
  }

  it("adds the offset to the hue and keeps the saturation and the brightness", () => {
    for (const key of ["oresri", "isence", "biramabi"] as const) {
      const colour = MEASURED[key].sun_color;
      const [hue, saturation, brightness] = hsbOf(sunOuterCoronaColour(colour));

      const offset = hsbOf(sunOuterCoronaColour(colour, 4));

      expect(offset[0], key).toBeCloseTo(hue + 4, 9);
      expect(offset[1], key).toBeCloseTo(saturation, 12);
      expect(offset[2], key).toBeCloseTo(brightness, 12);
    }
  });

  it("carries a hue past red round to the start of the wheel (OOColor.m:49-51)", () => {
    const colour = [1, 0, 0.02] as const;
    const [before] = hsbOf(sunOuterCoronaColour(colour));
    expect(before).toBeGreaterThan(356);

    const [hue] = hsbOf(sunOuterCoronaColour(colour, 4));

    expect(hue).toBeCloseTo(before + 4 - 360, 9);
  });

  it("leaves a grey sun grey, as Lave's is", () => {
    for (const offset of [0, 1.5, 4.1, 180]) {
      expect(sunOuterCoronaColour(MEASURED.lave.sun_color, offset)).toEqual([
        60, 60, 60,
      ]);
    }
  });

  it("is the colour of no offset when none is given", () => {
    for (const key of MEASURED_KEYS) {
      const colour = MEASURED[key].sun_color;
      expect(sunOuterCoronaColour(colour, 0)).toEqual(
        sunOuterCoronaColour(colour),
      );
    }
  });
});

describe("the disc against the capture", () => {
  // The disc saturates under Oolite's curve in every system, here and in the
  // capture, so this checks the rule's shape (white for every real sun), not
  // the factor 80: the corona band fit below is the check below saturation.
  // The capture's 7-radii `sun-disc-close` point is the solid disc; its
  // 40-radii `sun-disc` point reads a ring with a dark centre (plan 22.3-01,
  // deviation 9).
  it.each(MEASURED_KEYS)(
    "%s: the disc displays white, as Oolite's does",
    (key) => {
      const mapped = ooliteAcesFilm(sunDiscColour(MEASURED[key].sun_color));
      for (const channel of mapped) {
        expect(Math.round(255 * ooliteEncode(channel))).toBe(255);
      }
      for (const mean of scenePoint(key, "sun-disc-close")) {
        expect(mean - 0.5).toBeGreaterThanOrEqual(253);
      }
    },
  );
});

describe("the disc material", () => {
  it("is tone-mapped and carries the linear disc colour", () => {
    const system = MEASURED.biramabi;
    const material = materialsOf(sunOf(system)).disc;
    expect(material.toneMapped).toBe(true);
    expect(material.transparent).toBe(false);
    expect(material.depthWrite).toBe(true);
    expect(material.side).toBe(THREE.FrontSide);
    const disc = sunDiscColour(system.sun_color);
    expectRgbCloseTo(
      [material.color.r, material.color.g, material.color.b],
      disc,
      4,
    );
  });
});

describe("the corona band material", () => {
  it("adds colour x alpha once per triangle, over the disc's rim, behind what lies in front", () => {
    const { bands } = materialsOf(sunOf(MEASURED.lave));
    expect(bands.transparent).toBe(true);
    // Three's additive blend of premultiplied colour is ONE, ONE.
    expect(bands.blending).toBe(THREE.AdditiveBlending);
    expect(bands.premultipliedAlpha).toBe(true);
    expect(bands.depthWrite).toBe(false);
    expect(bands.depthTest).toBe(true);
    // Ring 0 of the bands coincides with the fan's rim, which writes depth: a
    // stricter test would leave a dark rim.
    expect(bands.depthFunc).toBe(THREE.LessEqualDepth);
    expect(bands.side).toBe(THREE.DoubleSide);
    expect(bands.forceSinglePass).toBe(true);
    expect(bands.toneMapped).toBe(true);
    expect(bands.vertexShader).toBe(CORONA_BAND_VERTEX_SHADER);
    expect(bands.fragmentShader).toBe(CORONA_BAND_FRAGMENT_SHADER);
  });

  it("writes the colour, then the tone map, then the colour space (rule P), and the logarithmic depth", () => {
    const at = (text: string): number =>
      CORONA_BAND_FRAGMENT_SHADER.indexOf(text);
    const colour = at("gl_FragColor = vec4(vColour * vAlpha, vAlpha);");
    const toneMap = at("#include <tonemapping_fragment>");
    const colourSpace = at("#include <colorspace_fragment>");
    expect(colour).toBeGreaterThan(-1);
    expect(toneMap).toBeGreaterThan(colour);
    expect(colourSpace).toBeGreaterThan(toneMap);
    expect(at("#include <logdepthbuf_fragment>")).toBeGreaterThan(-1);
    expect(CORONA_BAND_VERTEX_SHADER).toContain(
      "#include <logdepthbuf_vertex>",
    );
  });
});

describe("the sun mesh: Oolite's disc fan and corona bands (calculateGLArrays, OOSunEntity.m:438-547)", () => {
  it("is one mesh named sun: 2161 vertices, the fan in group 0, the bands in group 1", () => {
    const { sun } = sunOf(MEASURED.lave);
    expect(sun.name).toBe("sun");
    expect(sun.geometry.getAttribute("position").count).toBe(2161);
    expect(sun.geometry.getIndex()?.count).toBe(1080 + 8640);
    expect(sun.geometry.groups).toEqual([
      { start: 0, count: 1080, materialIndex: 0 },
      { start: 1080, count: 8640, materialIndex: 1 },
    ]);
  });

  it.each(MEASURED_KEYS)(
    "%s: draws writeCoronaArrays' positions, colours and alphas of its own shimmer at 2 sun radii",
    (key) => {
      const body = sunSeenFrom(MEASURED[key], 2);
      const shimmer = shimmerOf(MEASURED[key]);
      for (const seconds of [0, 0.2]) {
        body.update(seconds, cameraAtOrigin());
        shimmer.step(seconds);
      }

      const { geometry } = body.sun;
      const expected = createCoronaArrays();
      writeCoronaArrays(
        {
          ...meanCoronaInput(MEASURED[key]),
          outerCoronaColour: sunOuterCoronaColour(
            MEASURED[key].sun_color,
            shimmer.hueOffsetDegrees,
          ),
          rvalue: shimmer.rvalue,
          stage: shimmer.stage,
        },
        2 * SUN_RADIUS,
        expected,
      );
      expect(shimmer.stage).toBeGreaterThan(0);
      expect(geometry.getAttribute("position").array).toEqual(
        expected.position,
      );
      expect(geometry.getAttribute("aColour").array).toEqual(expected.colour);
      expect(geometry.getAttribute("aAlpha").array).toEqual(expected.alpha);
    },
  );

  it("draws ring 2 in the outer corona colour at its own hue offset, not at the sun's hue", () => {
    const system = MEASURED.oresri;
    const { geometry } = sunSeenFrom(system, 2).sun;
    const shimmer = shimmerOf(system);
    const outer = sunOuterCoronaColour(
      system.sun_color,
      shimmer.hueOffsetDegrees,
    );
    const plain = sunOuterCoronaColour(system.sun_color);
    expect(shimmer.hueOffsetDegrees).toBeGreaterThan(0.1);

    const colours = geometry.getAttribute("aColour");
    for (let i = 0; i < CORONA_SEGMENTS; i += 1) {
      // Ring 2's red is 0.74 plus 0.4 times the first noise value, its blue
      // the same with the third (OOSunEntity.m:442-443, 531-536). Its green may
      // be clamped.
      const vertex = 1 + 3 * CORONA_SEGMENTS + i;
      const noise = (k: number): number =>
        0.74 + 0.4 * system.corona_hues * (shimmer.rvalue[k] ?? NaN);
      const red = colours.getX(vertex) / noise(i);
      const blue = colours.getZ(vertex) / noise(i + 2);
      expect(blue / red).toBeCloseTo(outer[2] / outer[0], 5);
      expect(red).toBeCloseTo(outer[0], 4);
    }
    expect(Math.abs(outer[1] / outer[0] - plain[1] / plain[0])).toBeGreaterThan(
      1e-3,
    );
  });
});

describe("the sun faces the eye, as Oolite's billboard does (OOMatrixForBillboard, OOSunEntity.m:243)", () => {
  // Facing the eye, every vertex of a ring lies at one angle from the
  // eye-to-sun line, so the rings keep their angular size on every side of the
  // sun; on a plane parallel to the screen they do not, once the sun is off the
  // view axis. The outer ring carries no noise, so it is a circle.
  it.each([
    ["off to the side of the view", [3_000, 0, -10_000]],
    ["above and behind the eye", [-2_000, 6_000, 4_000]],
    ["straight above the eye", [0, 10_000, 0]],
  ] as const)("holds for a sun %s", (_where, [x, y, z]) => {
    const body = sunOf(MEASURED.lave);
    const camera = cameraAtOrigin();
    camera.quaternion.setFromEuler(new THREE.Euler(0.3, -0.5, 0.1));
    camera.updateMatrixWorld();
    body.sun.position.set(x, y, z);

    body.update(0, camera);

    body.sun.updateMatrixWorld();
    const vertices = body.sun.geometry.getAttribute("position");
    const angles: number[] = [];
    for (let i = vertices.count - CORONA_SEGMENTS; i < vertices.count; i += 1) {
      const vertex = new THREE.Vector3()
        .fromBufferAttribute(vertices, i)
        .applyMatrix4(body.sun.matrixWorld);
      angles.push(vertex.angleTo(body.sun.position));
    }
    expect(Math.min(...angles)).toBeGreaterThan(0);
    // 1e-6 rad is about a thousandth of a pixel at the capture's 1173.9 px
    // focal length.
    expect(Math.max(...angles) - Math.min(...angles)).toBeLessThan(1e-6);
    body.dispose();
  });
});

describe("the sun mesh's distance, basis, bound and uploads (Phase 28 plan 03, D-05, D-08, D-10)", () => {
  const DEGREE = Math.PI / 180;
  const X = new THREE.Vector3(1, 0, 0);
  const Z = new THREE.Vector3(0, 0, 1);

  /** Place the sun `distance` metres from the eye (at the origin) toward `direction`. */
  function aim(
    body: SunBody,
    direction: THREE.Vector3,
    distance: number,
    seconds = 0,
  ): void {
    body.sun.position.copy(direction).normalize().multiplyScalar(distance);
    body.update(seconds, cameraAtOrigin());
  }

  /** The mesh's world axes: local +X is Oolite's v1, local +Z its v0. */
  function worldAxes(body: SunBody): { v1: THREE.Vector3; v0: THREE.Vector3 } {
    return {
      v1: X.clone().applyQuaternion(body.sun.quaternion),
      v0: Z.clone().applyQuaternion(body.sun.quaternion),
    };
  }

  /** The attribute versions: three uploads an attribute when its own rises. */
  function versions(body: SunBody): number[] {
    const attributes = body.sun.geometry.attributes;
    return ["position", "aColour", "aAlpha"].map((name) => {
      const attribute = attributes[name];
      if (!(attribute instanceof THREE.BufferAttribute)) {
        throw new Error(`the sun mesh has no ${name} attribute`);
      }
      return attribute.version;
    });
  }

  it("takes the distance from the camera's world position and leaves the mesh where it was placed", () => {
    // A camera off the origin, inside a moved parent: its own position alone
    // would give another distance.
    const rig = new THREE.Group();
    rig.position.set(5_000, -2_000, 700);
    const camera = cameraAtOrigin();
    camera.position.set(-300, 400, 1_200);
    rig.add(camera);
    rig.updateMatrixWorld(true);
    const eye = new THREE.Vector3(4_700, -1_600, 1_900);
    const toSun = new THREE.Vector3(2, -1, 2).normalize();
    const placed = eye.clone().addScaledVector(toSun, 2.5 * SUN_RADIUS);
    const body = sunOf(MEASURED.lave);
    body.sun.position.copy(placed);

    body.update(0, camera);

    expect(body.sun.position.toArray()).toEqual(placed.toArray());
    expect(worldAxes(body).v0.angleTo(toSun)).toBeLessThan(1e-6);
    // The fan's rim is pulled by R^2 / d, so its stored z gives d back.
    const rimZ = body.sun.geometry.getAttribute("position").getZ(1);
    expect(-(SUN_RADIUS ** 2) / rimZ).toBeCloseTo(2.5 * SUN_RADIUS, 2);
  });

  it.each([
    ["+Y in the XY plane", 1, new THREE.Vector3(1, 0, 0)],
    ["+Y in the YZ plane", 1, new THREE.Vector3(0, 0, 1)],
    ["-Y in the XY plane", -1, new THREE.Vector3(1, 0, 0)],
    ["-Y in the YZ plane", -1, new THREE.Vector3(0, 0, 1)],
  ] as const)(
    "does not turn over when the eye-to-sun line sweeps through world %s",
    (_where, pole, side) => {
      const body = sunOf(MEASURED.lave);
      let previous: THREE.Vector3 | undefined;
      let largestStep = 0;
      for (let step = -50; step <= 50; step += 1) {
        const angle = step * 0.1 * DEGREE;
        const direction = new THREE.Vector3(0, pole * Math.cos(angle), 0);
        direction.addScaledVector(side, Math.sin(angle));
        aim(body, direction, 3 * SUN_RADIUS);
        const { v1, v0 } = worldAxes(body);
        expect(v0.angleTo(direction)).toBeLessThan(1e-6);
        if (previous !== undefined) {
          largestStep = Math.max(largestStep, v1.angleTo(previous));
        }
        previous = v1;
      }
      expect(largestStep / DEGREE).toBeLessThanOrEqual(1);
    },
  );

  it.each([1, -1])(
    "turns half a turn where the line crosses world Z (sign %i), as Oolite's does",
    (pole) => {
      const body = sunOf(MEASURED.lave);
      const v1At = (degrees: number): THREE.Vector3 => {
        const angle = degrees * DEGREE;
        // Exactly (0, 0, +-1) at 0 degrees: the rule's special case.
        const direction = new THREE.Vector3(Math.sin(angle), 0, pole);
        aim(body, direction, 3 * SUN_RADIUS);
        const { v1 } = worldAxes(body);
        const arbitrary = degrees === 0 ? X : Z;
        const rule = direction.clone().normalize().cross(arbitrary).normalize();
        expect(v1.angleTo(rule)).toBeLessThan(1e-6);
        return v1;
      };
      const before = v1At(-0.1);
      v1At(0);
      const after = v1At(0.1);
      expect(before.angleTo(after) / DEGREE).toBeCloseTo(180, 3);
    },
  );

  it("is a pure rotation that faces the eye from every direction", () => {
    const body = sunOf(MEASURED.lave);
    const component = fc.double({ min: -1, max: 1, noNaN: true });
    fc.assert(
      fc.property(component, component, component, (x, y, z) => {
        const direction = new THREE.Vector3(x, y, z);
        fc.pre(direction.length() > 1e-3);
        aim(body, direction, 2 * SUN_RADIUS);
        body.sun.updateMatrixWorld();
        expect(body.sun.matrixWorld.determinant()).toBeCloseTo(1, 9);
        expect(worldAxes(body).v0.angleTo(direction)).toBeLessThan(1e-6);
      }),
    );
  });

  it("turns every fan triangle to the eye and holds every vertex in its bound at 2 sun radii", () => {
    const body = sunOf(MEASURED.lave);
    aim(body, new THREE.Vector3(1, 2, -3), 2 * SUN_RADIUS);
    body.sun.updateMatrixWorld();
    const { geometry, matrixWorld } = body.sun;
    const position = geometry.getAttribute("position");
    const index = geometry.getIndex();
    const fan = geometry.groups[0];
    if (index === null || fan === undefined) throw new Error("no fan group");
    const corner = (i: number): THREE.Vector3 =>
      new THREE.Vector3()
        .fromBufferAttribute(position, index.getX(i))
        .applyMatrix4(matrixWorld);

    let leastFacing = Infinity;
    const normal = new THREE.Vector3();
    for (let i = fan.start; i < fan.start + fan.count; i += 3) {
      const [a, b, c] = [corner(i), corner(i + 1), corner(i + 2)];
      new THREE.Triangle(a, b, c).getNormal(normal);
      // The eye is at the origin, so minus the corner points at it.
      leastFacing = Math.min(leastFacing, -normal.dot(a) / a.length());
    }
    expect(leastFacing).toBeGreaterThan(0);

    const bound = geometry.boundingSphere;
    if (bound === null) throw new Error("no bounding sphere");
    let farthest = 0;
    for (let i = 0; i < position.count; i += 1) {
      const vertex = new THREE.Vector3().fromBufferAttribute(position, i);
      farthest = Math.max(farthest, vertex.distanceTo(bound.center));
    }
    expect(farthest).toBeGreaterThan(SUN_RADIUS);
    // Float32 rounding of the stored vertices is a few 1e-5 m here.
    expect(farthest).toBeLessThanOrEqual(bound.radius + 1e-3);
  });

  it.each([0, 0.5, 1, 50])(
    "stays finite with the eye %d sun radii from the sun's centre",
    (radii) => {
      const body = sunSeenFrom(MEASURED.biramabi, radii);
      for (const name of ["position", "aColour", "aAlpha"]) {
        const values = Array.from(body.sun.geometry.getAttribute(name).array);
        expect(
          values.every((value) => Number.isFinite(value)),
          name,
        ).toBe(true);
      }
      expect(
        body.sun.quaternion.toArray().every((value) => Number.isFinite(value)),
      ).toBe(true);
      expect(body.sun.geometry.boundingSphere?.radius).toBeGreaterThan(
        SUN_RADIUS,
      );
      expect(body.sun.geometry.boundingSphere?.radius).toBeLessThan(Infinity);
    },
  );

  it("uploads the arrays once for a new distance and not again for the same one", () => {
    const body = sunOf(MEASURED.lave);
    aim(body, new THREE.Vector3(0, 0, -1), 3 * SUN_RADIUS);
    const first = versions(body);

    aim(body, new THREE.Vector3(0, 0, -1), 3 * SUN_RADIUS);
    expect(versions(body)).toEqual(first);

    aim(body, new THREE.Vector3(0, 0, -1), 2.9 * SUN_RADIUS);
    expect(versions(body)).toEqual(first.map((version) => version + 1));
  });

  it("uploads the arrays once for a later time at the same distance (Phase 28 plan 05, D-01)", () => {
    const body = sunOf(MEASURED.lave);
    const ahead = new THREE.Vector3(0, 0, -1);
    aim(body, ahead, 3 * SUN_RADIUS, 40);
    const first = versions(body);

    aim(body, ahead, 3 * SUN_RADIUS, 40.1);
    expect(versions(body)).toEqual(first.map((version) => version + 1));

    aim(body, ahead, 3 * SUN_RADIUS, 40.1);
    expect(versions(body)).toEqual(first.map((version) => version + 1));
  });

  it("uploads the arrays once when the time and the distance change together", () => {
    const body = sunOf(MEASURED.lave);
    const ahead = new THREE.Vector3(0, 0, -1);
    aim(body, ahead, 3 * SUN_RADIUS, 40);
    const first = versions(body);

    aim(body, ahead, 2.9 * SUN_RADIUS, 40.1);

    expect(versions(body)).toEqual(first.map((version) => version + 1));
  });

  it("stands still while the game is paused, and goes on from there", () => {
    const body = sunOf(MEASURED.lave);
    const ahead = new THREE.Vector3(0, 0, -1);
    const colours = (): number[] =>
      Array.from(body.sun.geometry.getAttribute("aColour").array);
    aim(body, ahead, 3 * SUN_RADIUS, 40);
    aim(body, ahead, 3 * SUN_RADIUS, 40.1);
    const paused = versions(body);
    const drawn = colours();

    for (let frame = 0; frame < 120; frame += 1) {
      aim(body, ahead, 3 * SUN_RADIUS, 40.1);
    }
    expect(versions(body)).toEqual(paused);
    expect(colours()).toEqual(drawn);

    aim(body, ahead, 3 * SUN_RADIUS, 40.2);
    expect(colours()).not.toEqual(drawn);
  });
});

describe("the drawn shimmer's strength over time (OOSunEntity.m:293-302, 451-480, 531-536)", () => {
  // What Oolite's lines give, worked out before any run of this code. A noise
  // value is blending x ((1 - s) A + s B), with A and B uniform on [0, 1) and
  // the stage s spread evenly over [0, 1] in time. Its variance is
  // blending^2 x 1/12 x mean((1 - s)^2 + s^2) = blending^2 x 1/12 x 2/3, so its
  // standard deviation is blending x sqrt(1/18). A ring's radius takes the mean
  // of three neighbouring values: blending x sqrt(1/54).
  //
  // The tolerance, also fixed beforehand. Lave's speed is at least 1.19 noise
  // sets a second, so 200 s hold at least 239 sets. The deviation read from n
  // independent sets scatters by 0.68 / sqrt(n) of itself (less for a single
  // value), and 119 vertices share no noise value: 0.4 %, four times that 1.6 %.
  // Reading the stage in steps of at most 0.22 adds at most 1.2 %, and taking
  // the mean from the same 239 sets 0.3 %. That is 3.1 %; 5 % leaves room for
  // the generator's own flaws.
  const TOLERANCE = 0.05;
  const FRAMES = 2_000;
  const FRAME_SECONDS = 0.1;
  const lave = MEASURED.lave;

  /**
   * The standard deviation in time of what `read` takes from Lave's drawn sun
   * at ring vertex `i`, over every third vertex: those share no noise value, and
   * stop short of Oolite's seam.
   */
  function deviationInTime(
    read: (geometry: THREE.BufferGeometry, i: number) => number,
  ): number {
    const body = sunSeenFrom(lave, 2);
    const camera = cameraAtOrigin();
    const vertices = Array.from({ length: 119 }, (_, k) => ({
      i: 3 * k,
      sum: 0,
      squares: 0,
    }));
    for (let frame = 0; frame < FRAMES; frame += 1) {
      body.update(frame * FRAME_SECONDS, camera);
      for (const vertex of vertices) {
        const value = read(body.sun.geometry, vertex.i);
        vertex.sum += value;
        vertex.squares += value * value;
      }
    }
    body.dispose();
    let variance = 0;
    for (const { sum, squares } of vertices) {
      variance += (squares / FRAMES - (sum / FRAMES) ** 2) / vertices.length;
    }
    return Math.sqrt(Math.max(0, variance));
  }

  /** The first vertex of band ring `ring`: the centre and the fan's rim come first. */
  function firstVertex(ring: number): number {
    return 1 + (1 + ring) * CORONA_SEGMENTS;
  }

  it.each([
    [1, 1 / 15],
    [2, 1 / 3],
    [3, 1 / 1.5],
  ] as const)(
    "moves ring %i's radius by Oolite's 0.04 / j of it",
    (ring, offset) => {
      const radius = SUN_RADIUS * (1 + offset * 8 * lave.corona_flare);
      const expected =
        (0.04 / ring) * radius * lave.corona_hues * Math.sqrt(1 / 54);

      const measured = deviationInTime((geometry, i) => {
        const position = geometry.getAttribute("position");
        const vertex = firstVertex(ring) + i;
        return Math.hypot(position.getX(vertex), position.getY(vertex));
      });

      expect(
        Math.abs(measured / expected - 1),
        `${String(measured)} m against ${String(expected)} m`,
      ).toBeLessThanOrEqual(TOLERANCE);
    },
  );

  it("moves ring 2's red by Oolite's 0.4 of the outer corona's", () => {
    // Lave's outer corona is (60, 60, 60), and the green clamp leaves red alone.
    const expected = 60 * 0.4 * lave.corona_hues * Math.sqrt(1 / 18);

    const measured = deviationInTime((geometry, i) =>
      geometry.getAttribute("aColour").getX(firstVertex(2) + i),
    );

    expect(
      Math.abs(measured / expected - 1),
      `${String(measured)} against ${String(expected)}`,
    ).toBeLessThanOrEqual(TOLERANCE);
  });
});

describe("coronaProfile: Oolite's ring table at its time means", () => {
  const lave = MEASURED.lave;
  const biramabi = MEASURED.biramabi;
  const laveProfile = coronaProfile(
    lave.sun_color,
    lave.corona_flare,
    lave.corona_hues,
  );
  const biramabiProfile = coronaProfile(
    biramabi.sun_color,
    biramabi.corona_flare,
    biramabi.corona_hues,
  );

  it("starts at the disc colour x 0.005 under Biramabi", () => {
    expectRgbCloseTo(
      scaled(biramabiProfile(1), MATERIAL_SCALE),
      [0.252996, 0.3813404, 0.4],
      6,
    );
  });

  it("matches the hand values at Lave's and Biramabi's sampled radii", () => {
    expect(lave.corona_flare).toBeCloseTo(0.028528, 6);
    expect(lave.corona_hues).toBeCloseTo(0.621948, 6);
    expect(biramabi.corona_flare).toBeCloseTo(0.026309, 6);
    expect(biramabi.corona_hues).toBeCloseTo(0.948486, 6);
    expectRgbCloseTo(
      scaled(laveProfile(1.07607), MATERIAL_SCALE),
      [0.17558, 0.17558, 0.17558],
      4,
    );
    const ring2Mean = (1 + (8 * 0.028528) / 3) * (1 + 0.01 * 0.621948);
    expectRgbCloseTo(
      scaled(laveProfile(ring2Mean), MATERIAL_SCALE),
      [0.15559, 0.15559, 0.15559],
      4,
    );
    expectRgbCloseTo(
      scaled(biramabiProfile(1.07016), MATERIAL_SCALE),
      [0.10221, 0.17596, 0.18666],
      4,
    );
  });

  it("puts ring 2 at 1 + w/3 with the factor 0.74 when corona_hues is 0", () => {
    const flare = lave.corona_flare;
    const profile = coronaProfile(lave.sun_color, flare, 0);
    const ring2 = 1 + (8 * flare) / 3;
    // Lave's outer corona colour is 0.75 of white; ring 2's alpha is 0.6.
    expectRgbCloseTo(profile(ring2), [0.333, 0.333, 0.333], 9);
  });

  it("raises a corona_flare below 0.01 to 0.01, as setRadius:andCorona: does", () => {
    const tiny = coronaProfile(lave.sun_color, 0.0001, lave.corona_hues);
    const floor = coronaProfile(lave.sun_color, 0.01, lave.corona_hues);
    for (const r of [1, 1.02, 1.05, 1.079]) expect(tiny(r)).toEqual(floor(r));
    expect(tiny(1.05)[0]).toBeGreaterThan(0);
    expect(tiny(1.0801)).toEqual([0, 0, 0]);
    const { geometry } = sunSeenFrom({ ...lave, corona_flare: 0.0001 }, 2).sun;
    // Six digits: the drawn radius is stored in single precision.
    expect(drawnCoronaRings(geometry, SUN_RADIUS)[4]?.radius).toBeCloseTo(
      1.08,
      6,
    );
  });

  it("is 0 inside the disc and beyond the corona's outer radius", () => {
    expect(biramabiProfile(0.999)).toEqual([0, 0, 0]);
    expect(biramabiProfile(0)).toEqual([0, 0, 0]);
    expect(biramabiProfile(1 + 8 * 0.026309 + 1e-9)).toEqual([0, 0, 0]);
    expect(biramabiProfile(Number.NaN)).toEqual([0, 0, 0]);
  });

  it("clamps a ring colour whose green dominates (OOSunEntity.m:537-539)", () => {
    // Pure green: blended (0.3, 1, 0.3), hue 120, saturation 0.7; the disc at
    // saturation 0.525 is (0.475, 1, 0.475) x 80. Ring 0 is not clamped; ring
    // 1 (factor 0.84 at corona_hues 0, alpha 0.95) takes red as its green.
    const flare = 0.03;
    const profile = coronaProfile([0, 1, 0], flare, 0);
    expectRgbCloseTo(profile(1), [0.475, 1, 0.475], 9);
    const ring1 = profile(1 + (8 * flare) / 15);
    const grey = 0.475 * 0.84 * 0.95;
    expectRgbCloseTo(ring1, [grey, grey, grey], 9);
  });

  it("puts the hue offset on rings 2 and 3 only (OOSunEntity.m:103-118)", () => {
    const { sun_color, corona_flare, corona_hues } = MEASURED.oresri;
    const plain = coronaProfile(sun_color, corona_flare, corona_hues);
    const offset = coronaProfile(sun_color, corona_flare, corona_hues, 4);
    const w = coronaWidth(corona_flare);
    const b = corona_hues;
    const ring1 = (1 + w / 15) * (1 + 0.02 * b);

    for (const r of [1, (1 + ring1) / 2, ring1 - 1e-9]) {
      expect(offset(r)).toEqual(plain(r));
    }
    const outer = scaled(
      sunOuterCoronaColour(sun_color, 4),
      1 / SUN_BRIGHTNESS_FACTOR,
    );
    for (const [radius, factor, alpha] of [
      [(1 + w / 3) * (1 + 0.01 * b), 0.74 + 0.2 * b, 0.6],
      [(1 + w / 1.5) * (1 + (0.02 * b) / 3), 0.64 + 0.35 * b, 0.1],
    ] as const) {
      expectRgbCloseTo(
        offset(radius),
        greenClamp(scaled(outer, factor * alpha)),
        9,
      );
      expect(offset(radius)).not.toEqual(plain(radius));
    }
  });
});

describe("the corona profile read from the drawn arrays", () => {
  /**
   * Rings 0 to 4 at the time means, worked out from Oolite's table as
   * `coronaProfile`'s doc states it: what a failure is reported against.
   */
  function meanRings(system: System): readonly {
    readonly radius: number;
    readonly colour: Rgb;
    readonly alpha: number;
  }[] {
    const w = coronaWidth(system.corona_flare);
    const b = system.corona_hues;
    const disc = sunDiscColour(system.sun_color);
    const outer = sunOuterCoronaColour(system.sun_color);
    const factor = (j: 1 | 2 | 3): number =>
      CORONA_ACTIVITY[j - 1]! + 0.5 * b * CORONA_ACTIVITY[j + 3]!;
    const radii = [
      1,
      (1 + w / 15) * (1 + 0.02 * b),
      (1 + w / 3) * (1 + 0.01 * b),
      (1 + w / 1.5) * (1 + (0.02 * b) / 3),
      1 + w,
    ];
    const colours: readonly Rgb[] = [
      disc,
      greenClamp(scaled(disc, factor(1))),
      greenClamp(scaled(outer, factor(2))),
      greenClamp(scaled(outer, factor(3))),
      [0, 0, 0],
    ];
    return radii.map((radius, j) => ({
      radius,
      colour: colours[j] ?? [0, 0, 0],
      alpha: (CORONA_RING_ALPHAS[j] ?? 0) * SUN_CORONA_ALPHA_FACTOR,
    }));
  }

  function ringDifferences(
    drawn: ReturnType<typeof drawnCoronaRings>,
    system: System,
  ): string {
    return meanRings(system)
      .map((mean, j) => {
        const ring = drawn[j];
        if (ring === undefined) return `ring ${String(j)} is missing`;
        const colour = ([0, 1, 2] as const).map((c) =>
          (ring.colour[c] - mean.colour[c]).toExponential(2),
        );
        return `ring ${String(j)}: radius ${(ring.radius - mean.radius).toExponential(2)}, colour ${colour.join(" ")}, alpha ${(ring.alpha - mean.alpha).toExponential(2)}`;
      })
      .join("\n");
  }

  it.each(MEASURED_KEYS)(
    "%s: the drawn profile equals coronaProfile",
    (key) => {
      // No sample at r = 1: coronaProfile jumps there from 0 to its peak, and
      // float32 stores the drawn ring 0 a step away from 1. The bound lies well
      // above float32 rounding (about 4e-6 of the peak across the narrowest band)
      // and far below a wrong ring radius, colour or alpha (a percent or more).
      const system = MEASURED[key];
      const arrays = createCoronaArrays();
      writeCoronaArrays(meanCoronaInput(system), 7 * SUN_RADIUS, arrays);
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute(
        "position",
        new THREE.BufferAttribute(arrays.position, 3),
      );
      geometry.setAttribute(
        "aColour",
        new THREE.BufferAttribute(arrays.colour, 3),
      );
      geometry.setAttribute(
        "aAlpha",
        new THREE.BufferAttribute(arrays.alpha, 1),
      );
      const rings = drawnCoronaRings(geometry, SUN_RADIUS);
      const drawn = coronaArraysProfile(geometry, SUN_RADIUS);
      const computed = coronaProfile(
        system.sun_color,
        system.corona_flare,
        system.corona_hues,
      );

      const end = Math.min(
        1 + coronaWidth(system.corona_flare),
        rings[4]?.radius ?? NaN,
      );
      const samples: number[] = [];
      for (let i = 0; 1 + (i + 0.5) * 0.001 < end; i += 1) {
        samples.push(1 + (i + 0.5) * 0.001);
      }
      let peak = 0;
      let worst = 0;
      for (const radius of samples) {
        const [a, b] = [drawn(radius), computed(radius)];
        for (const c of [0, 1, 2] as const) {
          peak = Math.max(peak, b[c]);
          worst = Math.max(worst, Math.abs(a[c] - b[c]));
        }
      }

      expect(samples.length).toBeGreaterThan(200);
      expect(peak).toBeGreaterThan(0.5);
      expect(worst, ringDifferences(rings, system)).toBeLessThanOrEqual(
        1e-4 * peak,
      );
    },
  );
});

// The corona band fit against the capture. A gate since debug session
// sun-corona-dimmer-than-oolite (decision D2, three-model consensus,
// 2026-11-30); plan 22.3-08 had recorded it only, while the fixture's on-axis
// radii made the fitted k read 2.2 to 3.4.

/** Oolite's displayed level of an HDR value, unrounded. */
function level(hdr: Rgb): Rgb {
  return ooliteLevelOfHdr(hdr);
}

function observed(mean: Rgb): Rgb {
  return [
    observedLevel(mean[0]),
    observedLevel(mean[1]),
    observedLevel(mean[2]),
  ];
}

/** Bisect the derivative of a one-variable least-squares objective on [lo, hi]. */
function minimise(
  objective: (x: number) => number,
  lo: number,
  hi: number,
): number {
  let a = lo;
  let b = hi;
  for (let i = 0; i < 200; i += 1) {
    const mid = 0.5 * (a + b);
    const h = Math.max(1e-12, 1e-7 * (b - a));
    if (objective(mid + h) - objective(mid - h) > 0) b = mid;
    else a = mid;
  }
  const best = 0.5 * (a + b);
  return objective(lo) <= objective(best) ? lo : best;
}

type Vec3 = readonly [number, number, number];

/**
 * The pose of one `sun-close` shot (plan 22.3-01): Oolite's `fovValue` is the
 * horizontal field of view, so the focal length is half the window width over
 * `tan(fovValue / 2)`; the principal point is the window centre; the probe
 * logs where the sun's centre projects and the eye's distance from it in sun
 * radii.
 */
interface SunClosePose {
  readonly focalPx: number;
  readonly principal: readonly [number, number];
  readonly sunCentre: readonly [number, number];
  readonly distanceRadii: number;
}

function sunClosePose(key: MeasuredKey, pass: string): SunClosePose {
  const [width, height] = capture.source.window;
  const shot = capture.source.sessions
    .filter((session) => session.system === key)
    .flatMap((session) =>
      (session.sunClose ?? []).map((pose) => ({
        fovValue: session.fovValue,
        pose,
      })),
    )
    .find((candidate) => candidate.pose.pass === pass);
  if (shot === undefined) {
    throw new Error(
      `the capture logs no sun-close pose for ${key} pass ${pass}`,
    );
  }
  return {
    focalPx: width / 2 / Math.tan(((shot.fovValue / 2) * Math.PI) / 180),
    principal: [width / 2, height / 2],
    sunCentre: shot.pose.projectedCentre,
    distanceRadii: shot.pose.sunDistanceRadii,
  };
}

function normalise(v: Vec3): Vec3 {
  const length = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / length, v[1] / length, v[2] / length];
}

/**
 * Plan 22.3-01's ON-AXIS reading of a pixel distance from the sun's projected
 * centre (`radiusPx / focalPx` taken as the tangent), which is how the
 * fixture's `coronaProfile[].radiusSun` was derived. Valid only for a sun on
 * the view axis; the capture's sun is 200 px off it, so this is not the ring
 * radius of a patch (`ringRadiusAt` is).
 */
function onAxisRingRadius(pose: SunClosePose, radiusPx: number): number {
  return ringRadiusOfTangent(radiusPx / pose.focalPx, pose.distanceRadii);
}

/**
 * The ring radius, in sun radii, that Oolite draws at a screen point (window
 * pixels, continuous) of a `sun-close` shot; below 1 the point is on the disc.
 *
 * Oolite draws the disc and the rings on a billboard that faces the eye
 * (`OOMatrixForBillboard(position, viewpointPosition)`, `OOSunEntity.m:243`;
 * `OOMatrix.m:186-205`) and pulls a ring of radius `r` toward the eye by
 * `r^2 / d` (`calculateGLArrays`, `OOSunEntity.m:481-487`), so ring `rho`
 * lies at the angle `atan(rho d / (d^2 - rho^2))` from the eye-to-sun line,
 * `d` the eye's distance in sun radii. The angle is the one between the rays
 * through the point and through the sun's centre. The shot's sun is 200 px
 * right of the window centre, where perspective stretches its outward side:
 * reading the radius from the pixel distance to the projected centre with the
 * on-axis formula (the fixture's `radiusSun`) puts every patch, all on that
 * side, 4 to 5 % too far out.
 */
function ringRadiusAt(pose: SunClosePose, x: number, y: number): number {
  const ray = (sx: number, sy: number): Vec3 =>
    normalise([
      (sx - pose.principal[0]) / pose.focalPx,
      (sy - pose.principal[1]) / pose.focalPx,
      1,
    ]);
  const sun = ray(pose.sunCentre[0], pose.sunCentre[1]);
  const point = ray(x, y);
  const cos = sun[0] * point[0] + sun[1] * point[1] + sun[2] * point[2];
  const sin = Math.hypot(
    sun[1] * point[2] - sun[2] * point[1],
    sun[2] * point[0] - sun[0] * point[2],
    sun[0] * point[1] - sun[1] * point[0],
  );
  return ringRadiusOfTangent(sin / cos, pose.distanceRadii);
}

/**
 * The ring radius at every pixel centre of a patch rectangle, the rectangle
 * moved `shift` pixels away from the sun's projected centre.
 */
function rectRadii(
  pose: SunClosePose,
  rect: readonly [number, number, number, number],
  shift: number,
): number[] {
  const [x0, y0, width, height] = rect;
  const dx = x0 + width / 2 - pose.sunCentre[0];
  const dy = y0 + height / 2 - pose.sunCentre[1];
  const length = Math.hypot(dx, dy);
  const ux = length > 0 ? dx / length : 0;
  const uy = length > 0 ? dy / length : 0;
  const radii: number[] = [];
  for (let y = y0; y < y0 + height; y += 1) {
    for (let x = x0; x < x0 + width; x += 1) {
      radii.push(
        ringRadiusAt(pose, x + 0.5 + shift * ux, y + 0.5 + shift * uy),
      );
    }
  }
  return radii;
}

interface FitPatch {
  readonly system: MeasuredKey;
  readonly ring: string;
  /** The ring radius at the rectangle's centre. */
  readonly radiusSun: number;
  /**
   * The fixture's `radiusSun`, kept as the record of what plan 22.3-01's
   * reader computed (decision D3): the ON-AXIS reading of `radiusPx`
   * (`onAxisRingRadius`), 4 to 5 % above the patch's true ring radius because
   * the capture's sun is off axis. Printed as `fixtureR` for comparison only;
   * never use it as a ring radius.
   */
  readonly fixtureRadiusSun: number;
  readonly pixels: readonly number[];
  readonly pixelsOut: readonly number[];
  readonly pixelsIn: readonly number[];
  /** The raw patch mean (with the dither). */
  readonly measured: Rgb;
  readonly sd: Rgb;
}

function bandPatches(key: MeasuredKey): FitPatch[] {
  // Bloom-off rows only: Oolite adds bloom before the curve.
  const rows = capture.coronaProfile
    .filter((row) => row.system === key && row.bloom === "off")
    .sort((p, q) => p.radiusPx - q.radiusPx);
  return rows.map((row) => {
    const pose = sunClosePose(key, row.pass);
    const [x0, y0, width, height] = row.rect;
    return {
      system: key,
      ring: row.ring,
      radiusSun: ringRadiusAt(pose, x0 + width / 2, y0 + height / 2),
      fixtureRadiusSun: row.radiusSun,
      pixels: rectRadii(pose, row.rect, 0),
      pixelsOut: rectRadii(pose, row.rect, 1),
      pixelsIn: rectRadii(pose, row.rect, -1),
      measured: row.mean,
      sd: row.sd,
    };
  });
}

function glareScale(key: MeasuredKey): number {
  const reference = observed(scenePoint(key, "sun-glare-ref"));
  const disc = sunDiscColour(MEASURED[key].sun_color);
  const objective = (g: number): number => {
    const predicted = level(scaled(disc, g));
    return (
      (predicted[0] - reference[0]) ** 2 +
      (predicted[1] - reference[1]) ** 2 +
      (predicted[2] - reference[2]) ** 2
    );
  };
  return minimise(objective, 0, 1e-2);
}

/** Which hue offset of the outer corona a fit runs at. */
type HueOffset = "none" | "production";

/**
 * The mean byte over a patch's pixels at corona scale `k`: a pixel inside ring
 * 0 shows the opaque disc (drawn with blending off, `OOSunEntity.m:403-409`),
 * any other pixel the corona profile the sun mesh draws from the capture's 7
 * sun radii, averaged over two minutes of its shimmer
 * (`coronaArraysTimeMeanProfile`), both plus the disc-coloured glare `g`, and
 * every pixel below 255 the dither's half level. `drift` moves rings 1 to 4
 * outward (Oolite's radius noise); the disc edge, ring 0, has no noise.
 */
function predictor(
  key: MeasuredKey,
  g: number,
  hueOffset: HueOffset,
): (k: number, radii: readonly number[], drift?: number) => Rgb {
  const system = MEASURED[key];
  const profile = coronaArraysTimeMeanProfile(system, {
    sunRadius: SUN_RADIUS,
    hueOffset,
  });
  const disc = sunDiscColour(system.sun_color);
  const glare = scaled(disc, g);
  return (k, radii, drift = 0) => {
    const sum: [number, number, number] = [0, 0, 0];
    for (const radius of radii) {
      const hdr =
        radius < 1
          ? disc
          : scaled(profile(Math.max(1, radius + drift)), k * MATERIAL_SCALE);
      const shown = level([
        hdr[0] + glare[0],
        hdr[1] + glare[1],
        hdr[2] + glare[2],
      ]);
      for (const c of [0, 1, 2] as const) {
        sum[c] += Math.min(255, shown[c] + DITHER_MEAN_LEVELS);
      }
    }
    const n = Math.max(1, radii.length);
    return [sum[0] / n, sum[1] / n, sum[2] / n];
  };
}

function sumSquares(
  patches: readonly FitPatch[],
  predict: (patch: FitPatch, k: number) => Rgb,
  k: number,
): number {
  let total = 0;
  for (const patch of patches) {
    const p = predict(patch, k);
    for (const c of [0, 1, 2] as const)
      total += (p[c] - patch.measured[c]) ** 2;
  }
  return total;
}

const fmt = (x: number): string => x.toFixed(3);
const fmtRgb = (rgb: Rgb): string => rgb.map(fmt).join(",");

/** The five band patches plan 22.3-01 read per system and pass, ring 1 to ring 3 outward. */
const BAND_RINGS = ["ring1", "ring1-2", "ring2", "ring2-3", "ring3"] as const;

/** The range each system's fitted k must lie in; k = 1 is Oolite's 80 x 0.005. */
const K_PER_SYSTEM = { min: 0.85, max: 1.15 } as const;

/** The range the k fitted over all twenty patches must lie in. */
const K_POOLED = { min: 0.93, max: 1.07 } as const;

/** A patch channel's residual may reach its uncertainty, or this many levels where that is smaller. */
const RESIDUAL_FLOOR_LEVELS = 1;

/** The largest RMS residual, in levels, over a system's unsaturated patches and channels. */
const RMS_LIMIT_LEVELS = 4;

/** The lowest level a patch on the disc may read on any channel. */
const SATURATED_MIN_LEVEL = 254;

/** The time limit of a case that averages 3600 drawn frames or reads a fit that does. */
const TIME_MEAN_TIMEOUT_MS = 60_000;

type Predict = ReturnType<typeof predictor>;

function rgbOf(value: (c: 0 | 1 | 2) => number): Rgb {
  return [value(0), value(1), value(2)];
}

interface PatchResult {
  readonly patch: FitPatch;
  /** Every pixel of the patch lies inside ring 0, on the opaque disc. */
  readonly onDisc: boolean;
  /** The predicted patch mean at the system's fitted k. */
  readonly predicted: Rgb;
  /** The predicted patch mean at k = 1 (Oolite's own scale). */
  readonly atOolite: Rgb;
  /** Measured minus predicted, per channel, at the fitted k. */
  readonly residual: Rgb;
  /** Half the change for a one-pixel move of the patch, radially. */
  readonly slopePerPx: Rgb;
  /** Half the change for Oolite's radius noise of 2 % of the sun's radius. */
  readonly shimmer: Rgb;
  /** `slopePerPx` and `shimmer` in quadrature. */
  readonly uncertainty: Rgb;
}

interface SystemFit {
  readonly k: number;
  /** The disc-coloured glare scale read from the system's glare reference. */
  readonly glare: number;
  readonly predict: Predict;
  readonly patches: readonly PatchResult[];
  /** RMS residual over the channels of the patches off the disc, in levels. */
  readonly rms: number;
}

function fitSystem(key: MeasuredKey, hueOffset: HueOffset = "none"): SystemFit {
  const patches = bandPatches(key);
  const glare = glareScale(key);
  const predict = predictor(key, glare, hueOffset);
  const k = minimise(
    (x) => sumSquares(patches, (patch, kk) => predict(kk, patch.pixels), x),
    0,
    20,
  );
  const results = patches.map((patch): PatchResult => {
    const predicted = predict(k, patch.pixels);
    const plus = predict(k, patch.pixelsOut);
    const minus = predict(k, patch.pixelsIn);
    const shimmerPlus = predict(k, patch.pixels, 0.02);
    const shimmerMinus = predict(k, patch.pixels, -0.02);
    const slopePerPx = rgbOf((c) => (plus[c] - minus[c]) / 2);
    const shimmer = rgbOf(
      (c) => Math.abs(shimmerPlus[c] - shimmerMinus[c]) / 2,
    );
    return {
      patch,
      onDisc: patch.pixels.every((radius) => radius < 1),
      predicted,
      atOolite: predict(1, patch.pixels),
      residual: rgbOf((c) => patch.measured[c] - predicted[c]),
      slopePerPx,
      shimmer,
      uncertainty: rgbOf((c) => Math.hypot(slopePerPx[c], shimmer[c])),
    };
  });
  const offDisc = results
    .filter((result) => !result.onDisc)
    .flatMap((result) => [...result.residual]);
  const rms = Math.sqrt(
    offDisc.reduce((sum, value) => sum + value * value, 0) / offDisc.length,
  );
  return { k, glare, predict, patches: results, rms };
}

const systemFits = new Map<MeasuredKey, SystemFit>();

function systemFit(key: MeasuredKey): SystemFit {
  const cached = systemFits.get(key);
  if (cached !== undefined) return cached;
  const fit = fitSystem(key);
  systemFits.set(key, fit);
  return fit;
}

function withinBound(result: PatchResult, c: 0 | 1 | 2): boolean {
  return (
    Math.abs(result.residual[c]) <=
    Math.max(result.uncertainty[c], RESIDUAL_FLOOR_LEVELS)
  );
}

function printFit(key: MeasuredKey, fit: SystemFit): void {
  console.log(
    `CORONA-FIT system=${key} k=${fit.k.toFixed(4)} g=${fit.glare.toExponential(4)} patches=${String(fit.patches.length)} rmsOffDisc=${fit.rms.toFixed(3)}`,
  );
  for (const result of fit.patches) {
    const { patch } = result;
    const fits = ([0, 1, 2] as const).every((c) => withinBound(result, c));
    // `fixtureR` is the fixture's on-axis `radiusSun`, printed beside the
    // true ring radius `r` for comparison only (decision D3): it is not a
    // ring radius and no prediction reads it.
    console.log(
      `CORONA-PATCH system=${key} ring=${patch.ring} r=${patch.radiusSun.toFixed(4)} fixtureR=${patch.fixtureRadiusSun.toFixed(4)} onDisc=${String(result.onDisc)} measured=${fmtRgb(patch.measured)} predicted=${fmtRgb(result.predicted)} atK1=${fmtRgb(result.atOolite)} residual=${fmtRgb(result.residual)} slopePerPx=${fmtRgb(result.slopePerPx)} shimmer=${fmtRgb(result.shimmer)} uncertainty=${fmtRgb(result.uncertainty)} sd=${fmtRgb(patch.sd)} fits=${fits ? "yes" : "no"}`,
    );
  }
}

describe("corona band fit against the capture (gated, decision D2)", () => {
  // What the gate guards: the corona profile the sun mesh draws, read from its
  // attributes 7 sun radii away and averaged over 3600 frames, two minutes of
  // the shimmer at 30 frames a second (Oolite's ring table with its noise and
  // its green clamp vertex by vertex, the alpha factor 0.005 included), the
  // tone-map model (`ooliteLevelOfHdr` and the dither) and the compiled
  // content values
  // (`sun_color`, `corona_flare`, `corona_hues`), replayed at each patch pixel
  // through Oolite's eye-facing billboard geometry and the capture's logged
  // pose. It reads the drawn lateral radius, colour and alpha, not the pull
  // toward the eye: the stored z is pinned in tests/render/sun-corona.test.ts,
  // and the mesh's orientation is the job of "the sun faces the eye" above.
  //
  // The gate runs with no hue offset of the outer corona. Oolite draws a new
  // one, up to 4.1 degrees, at every screen change, so the captures' own is
  // unknown. The frames without the offset are built beside `createSun`, and
  // the case below holds them to it at grey Lave, where an offset shows
  // nothing. The fit at each sun's own offset is logged, not gated.
  //
  // The ring1 patches lie wholly inside ring 0, on the opaque disc, so their
  // prediction is the saturated disc whatever k is: they check that the disc
  // saturates on both sides and carry no information about k.
  //
  // What the capture cannot show: at their true ring radii the outermost
  // patches ("ring3") lie between rings 2 and 3, so ring 3 and the band out to
  // ring 4 are not measured; a doubled ring-3 alpha still passes (RMS at most
  // 2.7 levels). A 10 % change of the alpha factor or a ring-2 alpha of 0.5
  // fails.

  it("has the five bloom-off band patches in every measured system, twenty in all", () => {
    let total = 0;
    for (const key of MEASURED_KEYS) {
      const rings = bandPatches(key).map((patch) => patch.ring);
      expect(rings, key).toEqual([...BAND_RINGS]);
      total += rings.length;
    }
    expect(total).toBe(20);
  });

  it.each(MEASURED_KEYS)(
    "%s: one k in [0.85, 1.15] puts every patch channel within max(uncertainty, 1 level), RMS off the disc at most 4 levels",
    (key) => {
      const fit = systemFit(key);
      printFit(key, fit);
      expect(fit.patches).toHaveLength(BAND_RINGS.length);
      expect(fit.k).toBeGreaterThanOrEqual(K_PER_SYSTEM.min);
      expect(fit.k).toBeLessThanOrEqual(K_PER_SYSTEM.max);
      for (const result of fit.patches) {
        for (const c of [0, 1, 2] as const) {
          expect(
            Math.abs(result.residual[c]),
            `${key} ${result.patch.ring} channel ${String(c)}`,
          ).toBeLessThanOrEqual(
            Math.max(result.uncertainty[c], RESIDUAL_FLOOR_LEVELS),
          );
        }
      }
      expect(fit.rms).toBeLessThanOrEqual(RMS_LIMIT_LEVELS);
    },
    TIME_MEAN_TIMEOUT_MS,
  );

  it(
    "offset-0 frames equal createSun Lave colour alpha and position",
    () => {
      const production = productionCoronaFrames(MEASURED.lave, SUN_RADIUS);
      const built = coronaFramesWithoutHueOffset(MEASURED.lave, SUN_RADIUS);
      const differing = { aColour: 0, aAlpha: 0, position: 0 };
      let frames = 0;

      for (; frames < TIME_MEAN_FRAMES; frames += 1) {
        production.draw(frames);
        built.draw(frames);
        for (const name of ["aColour", "aAlpha", "position"] as const) {
          const drawn = production.geometry.getAttribute(name).array;
          const expected = built.geometry.getAttribute(name).array;
          const same =
            drawn.length === expected.length &&
            drawn.every((value, i) => value === expected[i]);
          if (!same) differing[name] += 1;
        }
      }

      expect(frames).toBe(3600);
      expect(differing.aColour, "frames with another colour").toBe(0);
      expect(differing.aAlpha, "frames with another alpha").toBe(0);
      expect(differing.position, "frames with another position").toBe(0);
    },
    TIME_MEAN_TIMEOUT_MS,
  );

  it.each(MEASURED_KEYS)(
    "%s: reports the fit at the sun's own hue offset, which gates nothing",
    (key) => {
      const fit = fitSystem(key, "production");

      console.log(
        `CORONA-FIT-OWN-OFFSET system=${key} offset=${shimmerOf(MEASURED[key]).hueOffsetDegrees.toFixed(4)} k=${fit.k.toFixed(4)} rmsOffDisc=${fit.rms.toFixed(3)}`,
      );
      expect(fit.patches).toHaveLength(BAND_RINGS.length);
      expect(Number.isFinite(fit.k) && Number.isFinite(fit.rms)).toBe(true);
    },
    TIME_MEAN_TIMEOUT_MS,
  );

  it.each(MEASURED_KEYS)(
    "%s: only the ring1 patch lies on the disc, read at 254 or more and predicted at 255",
    (key) => {
      const onDisc = systemFit(key).patches.filter((result) => result.onDisc);
      expect(onDisc.map((result) => result.patch.ring)).toEqual(["ring1"]);
      for (const result of onDisc) {
        for (const c of [0, 1, 2] as const) {
          expect(result.patch.measured[c]).toBeGreaterThanOrEqual(
            SATURATED_MIN_LEVEL,
          );
          expect(result.predicted[c]).toBe(255);
        }
      }
    },
    TIME_MEAN_TIMEOUT_MS,
  );

  it(
    "fits the twenty patches pooled at one k in [0.93, 1.07]",
    { timeout: TIME_MEAN_TIMEOUT_MS },
    () => {
      const pooled = MEASURED_KEYS.flatMap((key) => {
        const fit = systemFit(key);
        return fit.patches.map((result) => ({
          patch: result.patch,
          predict: fit.predict,
        }));
      });
      expect(pooled).toHaveLength(20);
      const k = minimise(
        (x) => {
          let total = 0;
          for (const { patch, predict } of pooled) {
            total += sumSquares([patch], (p, kk) => predict(kk, p.pixels), x);
          }
          return total;
        },
        0,
        20,
      );
      console.log(
        `CORONA-FIT system=pooled k=${k.toFixed(4)} patches=${String(pooled.length)}`,
      );
      expect(k).toBeGreaterThanOrEqual(K_POOLED.min);
      expect(k).toBeLessThanOrEqual(K_POOLED.max);
    },
  );

  it("finds the fixture's radiusSun to be the on-axis reading of its radiusPx, not the ring radius (decision D3)", () => {
    // The fixture keeps plan 22.3-01's on-axis numbers as the record of what
    // its reader computed. If this fails, someone changed the field: keep it
    // on-axis, and read ring radii through `ringRadiusAt` instead. The
    // reader's projection constants differ from this replay's in the fifth
    // digit (every `radiusPx` is about 0.003 px short, up to 2.2e-5 in the
    // radius), far below the 4 to 5 % by which the on-axis reading misses the
    // true ring radius, so 1e-4 still tells the two apart.
    let rows = 0;
    for (const key of MEASURED_KEYS) {
      for (const row of capture.coronaProfile.filter((r) => r.system === key)) {
        const pose = sunClosePose(key, row.pass);
        const at = `${key} ${row.ring} pass ${row.pass}`;
        expect(
          Math.abs(onAxisRingRadius(pose, row.radiusPx) - row.radiusSun),
          at,
        ).toBeLessThan(1e-4);
        rows += 1;
      }
    }
    expect(rows).toBe(2 * 20);
  });
});
