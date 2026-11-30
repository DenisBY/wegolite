// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The sun disc and corona on the output contract (Phase 22.3 plan 08,
 * WORLD-22): Oolite's disc colour, its corona ring table at the time means,
 * the two materials, and the comparison with the Oolite capture of plan
 * 22.3-01 (`tests/fixtures/oolite-reference/scene-colour.json`).
 *
 * Hand values come from plan 22.3-08's interfaces block, derived from
 * `OOSunEntity.m` and `OOColor.m` at 7437f22 on the compiled `sun_color`,
 * `corona_flare` and `corona_hues`; none is re-pinned from a run of this code.
 */

import { readFileSync } from "node:fs";

import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import { SystemSchema } from "../../src/content/schemas/system.js";
import type { System } from "../../src/content/types.js";
import {
  CORONA_TEXTURE_SIZE,
  SUN_BRIGHTNESS_FACTOR,
  SUN_CORONA_ALPHA_FACTOR,
  coronaProfile,
  createSun,
  sunDiscColour,
} from "../../src/render/bodies/sun.js";
import { linearToSrgb } from "../../src/render/color.js";
import {
  DITHER_MEAN_LEVELS,
  observedLevel,
  ooliteAcesFilm,
  ooliteEncode,
  ooliteLevelOfHdr,
} from "../../src/render/oolite-output.js";
import type { Rgb } from "../../src/render/lighting.js";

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

function sunOf(system: System): ReturnType<typeof createSun> {
  return createSun(system, 1000, system.sun_color);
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
    const material = sunOf(system).sun.material as THREE.MeshBasicMaterial;
    expect(material).toBeInstanceOf(THREE.MeshBasicMaterial);
    expect(material.toneMapped).toBe(true);
    const disc = sunDiscColour(system.sun_color);
    expectRgbCloseTo(
      [material.color.r, material.color.g, material.color.b],
      disc,
      4,
    );
  });
});

describe("the corona material", () => {
  it("is additive, transparent, tone-mapped, at 80 x 0.005, with an opaque sRGB data map", () => {
    const material = sunOf(MEASURED.lave).corona
      .material as THREE.MeshBasicMaterial;
    expect(material.transparent).toBe(true);
    expect(material.blending).toBe(THREE.AdditiveBlending);
    expect(material.opacity).toBe(1);
    expect(material.toneMapped).toBe(true);
    expectRgbCloseTo(
      [material.color.r, material.color.g, material.color.b],
      [0.4, 0.4, 0.4],
      12,
    );
    const map = material.map;
    expect(map).toBeInstanceOf(THREE.DataTexture);
    expect(map?.colorSpace).toBe(THREE.SRGBColorSpace);
    const data = (map as THREE.DataTexture).image.data as Uint8Array;
    expect(data.length).toBe(CORONA_TEXTURE_SIZE * CORONA_TEXTURE_SIZE * 4);
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] !== 255)
        throw new Error(`alpha byte ${String(i)} is ${String(data[i])}`);
    }
  });

  it.each(["lave", "biramabi"] as const)(
    "%s: every texel is the profile at its own radius, the disc's texels the ring-0 value",
    (key) => {
      const system = MEASURED[key];
      const body = sunOf(system);
      const map = (body.corona.material as THREE.MeshBasicMaterial)
        .map as THREE.DataTexture;
      const data = map.image.data as Uint8Array;
      const halfSide = 1 + 8 * system.corona_flare;
      const profile = coronaProfile(
        system.sun_color,
        system.corona_flare,
        system.corona_hues,
      );
      const inner = profile(1);
      const size = CORONA_TEXTURE_SIZE;
      let worst = 0;
      for (let y = 0; y < size; y += 1) {
        for (let x = 0; x < size; x += 1) {
          const u = (((x + 0.5) / size) * 2 - 1) * halfSide;
          const v = (((y + 0.5) / size) * 2 - 1) * halfSide;
          const radius = Math.hypot(u, v);
          const expected = radius < 1 ? inner : profile(radius);
          for (const c of [0, 1, 2] as const) {
            const byte = data[(y * size + x) * 4 + c] ?? -1;
            worst = Math.max(
              worst,
              Math.abs(byte - 255 * linearToSrgb(expected[c])),
            );
          }
        }
      }
      expect(worst).toBeLessThanOrEqual(1);
    },
  );
});

describe("the corona faces the eye, as Oolite's billboard does (OOMatrixForBillboard, OOSunEntity.m:243)", () => {
  // Facing the eye, every corner of the square plane lies at one angle from
  // the eye-to-sun line, so the rings keep their angular size on every side
  // of the sun; a plane parallel to the screen does not, once the sun is off
  // the view axis.
  it.each([
    ["off to the side of the view", [30_000, 0, -100_000]],
    ["above and behind the eye", [-20_000, 60_000, 40_000]],
    ["straight above the eye", [0, 100_000, 0]],
  ] as const)("holds for a sun %s", (_where, [x, y, z]) => {
    const body = sunOf(MEASURED.lave);
    const camera = new THREE.PerspectiveCamera(60, 16 / 9, 1, 1e7);
    camera.position.set(0, 0, 0);
    camera.quaternion.setFromEuler(new THREE.Euler(0.3, -0.5, 0.1));
    camera.updateMatrixWorld();
    body.corona.position.set(x, y, z);

    body.update(0, camera);

    body.corona.updateMatrixWorld();
    const eye = camera.getWorldPosition(new THREE.Vector3());
    const toSun = body.corona.position.clone().sub(eye);
    const corners = body.corona.geometry.getAttribute("position");
    const angles: number[] = [];
    for (let i = 0; i < corners.count; i += 1) {
      const corner = new THREE.Vector3()
        .fromBufferAttribute(corners, i)
        .applyMatrix4(body.corona.matrixWorld);
      angles.push(corner.sub(eye).angleTo(toSun));
    }
    expect(angles.length).toBeGreaterThanOrEqual(4);
    expect(Math.min(...angles)).toBeGreaterThan(0);
    // 1e-6 rad is about a thousandth of a pixel at the capture's 1173.9 px
    // focal length; a screen-parallel plane misses by about 1e-3 rad here.
    // Straight above, Three's lookAt nudges its degenerate basis by 1e-4,
    // which leaves about 4e-8 rad.
    expect(Math.max(...angles) - Math.min(...angles)).toBeLessThan(1e-6);
    body.dispose();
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
    const body = createSun(
      { ...lave, corona_flare: 0.0001 },
      1000,
      lave.sun_color,
    );
    expect(body.coronaRadius).toBeCloseTo(1080, 9);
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
 * The radius `rho`, in sun radii, of the Oolite ring seen at the angle whose
 * tangent is `t` from the eye-to-sun line, the eye `d` sun radii from the
 * sun's centre: the smaller root of `t (d^2 - rho^2) = rho d`.
 */
function ringRadiusOfTangent(t: number, d: number): number {
  if (!(t > 0)) return 0;
  return (d * (Math.sqrt(1 + 4 * t * t) - 1)) / (2 * t);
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

/**
 * The mean byte over a patch's pixels at corona scale `k`: a pixel inside ring
 * 0 shows the opaque disc (drawn with blending off, `OOSunEntity.m:403-409`),
 * any other pixel the corona profile, both plus the disc-coloured glare `g`,
 * and every pixel below 255 the dither's half level. `drift` moves rings 1 to
 * 4 outward (Oolite's radius noise); the disc edge, ring 0, has no noise.
 */
function predictor(
  key: MeasuredKey,
  g: number,
): (k: number, radii: readonly number[], drift?: number) => Rgb {
  const system = MEASURED[key];
  const profile = coronaProfile(
    system.sun_color,
    system.corona_flare,
    system.corona_hues,
  );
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

function fitSystem(key: MeasuredKey): SystemFit {
  const patches = bandPatches(key);
  const glare = glareScale(key);
  const predict = predictor(key, glare);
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
  // What the gate guards: Wegolite's `coronaProfile` (Oolite's ring table at
  // its time means), the corona's material scale 80 x 0.005, the tone-map
  // model (`ooliteLevelOfHdr` and the dither) and the compiled content values
  // (`sun_color`, `corona_flare`, `corona_hues`), replayed at each patch
  // pixel through Oolite's eye-facing billboard geometry and the capture's
  // logged pose. It does not guard the rendered corona plane: the profile is
  // evaluated here directly, so the plane's orientation is the job of "the
  // corona faces the eye" above, and its missing close-range ring geometry
  // (rings pulled toward the eye by r^2/d, the disc fan; FIDELITY E-230) is
  // held by the todo behind tests/guards/sun-proximity-tripwire.test.ts.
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
  );

  it("fits the twenty patches pooled at one k in [0.93, 1.07]", () => {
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
  });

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
