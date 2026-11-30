// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Oolite's output chain against the capture of real Oolite (plan 22.3-05).
 *
 * The model of `src/render/oolite-output.ts` must reproduce every bloom-off
 * calibration-card patch of `tests/fixtures/oolite-reference/scene-colour.json`
 * within the tolerance the three-model vote fixed before any residual was
 * computed (rule 1, O1): `max(2.0, 2 x sd)` levels per channel, the observed
 * level being the patch mean less the dither's 0.5 (255 for a saturated
 * channel). The tolerance is never widened.
 *
 * The fixture's card records carry every tile's world centre and its NdotV
 * from the eye, and each pose's NdotL, but not the eye position or the sun
 * direction. The geometry is rebuilt from the fixture alone: the card normal
 * from the tile layout, the eye from the eight tiles' centres and NdotV, and
 * the sun direction from the NdotL 1.0 pose's normal (neither the card nor the
 * sun moves between poses). Every logged NdotL and NdotV is then checked
 * against the rebuilt geometry, so a wrong rebuild fails loudly.
 */

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";
import { z } from "zod";

import {
  ambientColourFor,
  sunLightFor,
  type Rgb,
} from "../../src/render/lighting";
import {
  ooliteAcesFilm,
  ooliteAlbedo,
  ooliteDisplayedLevel,
  observedLevel,
  orenNayarDiffuse,
  type CardPoint,
  type TileDecode,
  type Vec3,
} from "../../src/render/oolite-output";

/** Rule 1 (voted, plan 22.3-05 SUMMARY "The vote"): the per-channel tolerance floor and sd factor. */
const TOLERANCE_FLOOR_LEVELS = 2.0;
const TOLERANCE_SD_FACTOR = 2;

describe("ooliteAcesFilm", () => {
  it("should map black to black", () => {
    expect(ooliteAcesFilm([0, 0, 0])).toEqual([0, 0, 0]);
  });

  it("should map Oolite's hand values (highlightsFixLMT applied as a row-vector product)", () => {
    // Arrange: plan 22.3-05 interfaces, computed by the planner's independent script
    const cases: readonly { input: Rgb; expected: Rgb }[] = [
      { input: [0.18, 0.18, 0.18], expected: [0.105591, 0.105591, 0.10559] },
      { input: [1, 1, 1], expected: [0.619115, 0.619115, 0.619109] },
      { input: [0.5, 0.25, 0.1], expected: [0.352767, 0.153248, 0.057578] },
    ];

    for (const { input, expected } of cases) {
      // Act
      const mapped = ooliteAcesFilm(input);

      // Assert
      expectRgbClose(mapped, expected, 1e-5);
    }
  });
});

describe("orenNayarDiffuse", () => {
  it("should give A = 0.784483 at gloss 0.5 with the light and the view on the normal", () => {
    // Act
    const factor = orenNayarDiffuse([0, 0, 1], [0, 0, 1], [0, 0, 1], 0.5);

    // Assert
    expect(factor).toBeCloseTo(0.784483, 6);
  });

  it("should be plain Lambert at gloss 1", () => {
    // Arrange
    const light: Vec3 = [Math.sqrt(1 - 0.49), 0, 0.7];

    // Act
    const factor = orenNayarDiffuse(light, [0, 0, 1], [0, 0, 1], 1);

    // Assert
    expect(factor).toBeCloseTo(0.7, 12);
  });

  it("should add the B term when the eye leans toward the light", () => {
    // Arrange
    const light: Vec3 = [Math.sqrt(1 - 0.49), 0, 0.7];
    const eyeTowardLight: Vec3 = [Math.sin(0.3), 0, Math.cos(0.3)];
    const eyeAway: Vec3 = [-Math.sin(0.3), 0, Math.cos(0.3)];

    // Act
    const toward = orenNayarDiffuse(light, eyeTowardLight, [0, 0, 1], 0.5);
    const away = orenNayarDiffuse(light, eyeAway, [0, 0, 1], 0.5);

    // Assert
    expect(toward).toBeGreaterThan(0.7 * 0.784483 + 0.01);
    expect(away).toBeCloseTo(0.7 * 0.784483, 6);
  });
});

describe("ooliteDisplayedLevel", () => {
  it("should pin grey 87 under Lave, view on the normal, to Oolite's hand levels (the instrument's literal guards)", () => {
    // Arrange: plan 22.3-05 interfaces; Oren-Nayar at gloss 0.5, then Lambert (gloss 1)
    const orenNayar = [
      { ndotl: 1.0, level: 184.62 },
      { ndotl: 0.7, level: 161.149 },
      { ndotl: 0.4, level: 121.405 },
      { ndotl: 0.15, level: 64.459 },
      { ndotl: -0.5, level: 6.942 },
    ];
    const lambert = [
      { ndotl: 1.0, level: 198.525 },
      { ndotl: 0.7, level: 177.46 },
      { ndotl: 0.4, level: 138.625 },
      { ndotl: 0.15, level: 76.033 },
      { ndotl: -0.5, level: 6.942 },
    ];

    for (const [gloss, rows] of [
      [0.5, orenNayar],
      [1, lambert],
    ] as const) {
      for (const { ndotl, level } of rows) {
        // Act
        const shown = ooliteDisplayedLevel(
          lavePoint([87, 87, 87], ndotl, gloss),
        );

        // Assert
        expect(shown[0]).toBeCloseTo(level, 3);
      }
    }
  });

  it("should pin the (200, 60, 60) tile under Lave at NdotL 1.0 to red 255, green 167.483, blue 148.463 (the matrix path)", () => {
    // Act
    const shown = ooliteDisplayedLevel(lavePoint([200, 60, 60], 1, 0.5));

    // Assert
    expect(shown[0]).toBe(255);
    expect(shown[1]).toBeCloseTo(167.483, 3);
    expect(shown[2]).toBeCloseTo(148.463, 3);
  });

  it("should decode a texture map with pow 2.2 only under gamma correction, and never an untextured colour", () => {
    // Arrange
    const map = { bytes: [87, 87, 87] as Rgb, decode: "srgb-map" as const };

    // Act
    const decoded = ooliteAlbedo({ ...map, gammaCorrect: true });
    const gammaOff = ooliteAlbedo({ ...map, gammaCorrect: false });
    const untextured = ooliteAlbedo({
      bytes: [87, 87, 87],
      decode: "none",
      gammaCorrect: true,
    });

    // Assert
    expect(decoded[0]).toBeCloseTo(Math.pow(87 / 255, 2.2), 12);
    expect(gammaOff[0]).toBeCloseTo(87 / 255, 12);
    expect(untextured[0]).toBeCloseTo(87 / 255, 12);
    expect(
      ooliteDisplayedLevel(lavePoint([87, 87, 87], 1, 0.5, "none"))[0],
    ).toBeGreaterThan(
      ooliteDisplayedLevel(lavePoint([87, 87, 87], 1, 0.5, "srgb-map"))[0] + 20,
    );
  });
});

describe("the capture's card geometry, rebuilt from the fixture", () => {
  it("should reproduce every logged NdotL and per-tile NdotV to 1e-6", () => {
    // Arrange
    const fixture = loadFixture();

    // Act
    const patches = cardPatches(fixture);

    // Assert
    expect(patches).toHaveLength(4 * 5 * 2 * 8);
    for (const patch of patches) {
      expect(
        Math.abs(
          dot3(patch.point.normal, patch.point.light) - patch.loggedNdotl,
        ),
      ).toBeLessThan(1e-6);
      expect(
        Math.abs(dot3(patch.point.normal, patch.point.eye) - patch.loggedNdotv),
      ).toBeLessThan(1e-6);
    }
  });
});

describe("Oolite's chain against Lave's bloom-off card (O1)", () => {
  it("should reproduce every Lave bloom-off card tile patch within the voted tolerance", () => {
    // Arrange
    const patches = bloomOffCardPatches(loadFixture()).filter(
      (p) => p.system === "lave",
    );

    // Act
    const misses = toleranceMisses(patches);

    // Assert
    expect(patches).toHaveLength(5 * 8);
    expect(misses).toEqual([]);
  });
});

// Helpers

const str = z.string();
const num = str.transform((value, ctx) => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    ctx.addIssue({ code: "custom", message: `not a number: ${value}` });
    return z.NEVER;
  }
  return parsed;
});
const triple = z.tuple([num, num, num]);

const fixtureSchema = z.object({
  source: z.object({
    bloomDefault: z.enum(["on", "off"]),
    cardGloss: num,
    gammaCorrect: z.enum(["on", "off"]),
  }),
  systems: z.array(z.object({ key: str, sunColor: triple, ambientLevel: num })),
  tiles: z.array(
    z.object({ name: str, byte: triple, decode: z.enum(["srgb-map", "none"]) }),
  ),
  cards: z.array(
    z.object({
      system: str,
      pose: str,
      pass: str,
      bloom: z.enum(["on", "off"]),
      ndotl: num,
      tiles: z.array(
        z.object({
          name: str,
          mean: triple,
          sd: triple,
          ndotv: num,
          centre: triple,
        }),
      ),
    }),
  ),
});
type Fixture = z.infer<typeof fixtureSchema>;
type CardRecord = Fixture["cards"][number];

let cachedFixture: Fixture | undefined;

function loadFixture(): Fixture {
  cachedFixture ??= fixtureSchema.parse(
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
  return cachedFixture;
}

/** One measured card tile patch with its rebuilt Oolite point. */
interface CardPatch {
  readonly system: string;
  readonly pose: string;
  readonly bloom: "on" | "off";
  readonly tile: string;
  readonly point: CardPoint;
  readonly mean: Rgb;
  readonly sd: Rgb;
  readonly loggedNdotl: number;
  readonly loggedNdotv: number;
}

function cardPatches(fixture: Fixture): CardPatch[] {
  const out: CardPatch[] = [];
  for (const system of fixture.systems) {
    const records = fixture.cards.filter((c) => c.system === system.key);
    const full = records.find((c) => c.pose === "card-1.00");
    if (full === undefined)
      throw new Error(`no card-1.00 pose in ${system.key}`);
    const light = cardNormal(full);
    const { diffuse } = sunLightFor(system.sunColor);
    const ambient = ambientColourFor(
      system.sunColor,
      diffuse,
      system.ambientLevel,
    );
    for (const record of records) {
      const normal = cardNormal(record);
      const eyePosition = solveEye(record, normal);
      for (const tile of record.tiles) {
        const authored = fixture.tiles.find((t) => t.name === tile.name);
        if (authored === undefined)
          throw new Error(`unknown tile ${tile.name}`);
        out.push({
          system: system.key,
          pose: record.pose,
          bloom: record.bloom,
          tile: tile.name,
          point: {
            bytes: authored.byte,
            decode: authored.decode,
            gammaCorrect: fixture.source.gammaCorrect === "on",
            light,
            eye: unit(sub(eyePosition, tile.centre)),
            normal,
            gloss: fixture.source.cardGloss,
            sunDiffuse: diffuse,
            ambient,
          },
          mean: tile.mean,
          sd: tile.sd,
          loggedNdotl: record.ndotl,
          loggedNdotv: tile.ndotv,
        });
      }
    }
  }
  return out;
}

/** The bloom-off pass: the toggled pass when bloom starts on, else the default pass. */
function bloomOffCardPatches(fixture: Fixture): CardPatch[] {
  return cardPatches(fixture).filter((p) => p.bloom === "off");
}

interface Miss {
  readonly patch: string;
  readonly channel: number;
  readonly observed: number;
  readonly model: number;
  readonly residual: number;
  readonly tolerance: number;
}

function toleranceMisses(patches: readonly CardPatch[]): Miss[] {
  const misses: Miss[] = [];
  for (const patch of patches) {
    const model = ooliteDisplayedLevel(patch.point);
    for (const channel of [0, 1, 2] as const) {
      const observed = observedLevel(patch.mean[channel]);
      const tolerance = Math.max(
        TOLERANCE_FLOOR_LEVELS,
        TOLERANCE_SD_FACTOR * patch.sd[channel],
      );
      const residual = observed - model[channel];
      if (Math.abs(residual) > tolerance) {
        misses.push({
          patch: `${patch.system} ${patch.pose} ${patch.tile}`,
          channel,
          observed,
          model: model[channel],
          residual,
          tolerance,
        });
      }
    }
  }
  return misses;
}

/**
 * The card's front normal from its tile layout. The top row runs grey-220 to
 * grey-30 left to right on screen and the bottom row starts with white under
 * grey-220. In Oolite's world frame a view's `right x up` is its forward
 * direction, away from the viewer (the capture log's player basis has
 * `pRight x pUp = pFwd`, and the card's logged `right x up` is its `normal`
 * with the card's right equal to the player's left), so the normal toward the
 * viewer is `up x screenRight`. The opposite sign also fits every logged
 * NdotL and NdotV (the whole frame mirrors through the card plane), but it
 * flips the sign of Oren-Nayar's `ga` term, so the sign is fixed here from the
 * frame's handedness, not from the residuals.
 */
function cardNormal(record: CardRecord): Vec3 {
  const centre = (name: string): Vec3 => {
    const tile = record.tiles.find((t) => t.name === name);
    if (tile === undefined)
      throw new Error(`no ${name} tile in ${record.system} ${record.pose}`);
    return tile.centre;
  };
  const screenRight = sub(centre("grey-30"), centre("grey-220"));
  const up = sub(centre("grey-220"), centre("white"));
  return unit(cross(up, screenRight));
}

/**
 * The eye position: the point whose unit vectors to the eight tile centres
 * have the logged NdotV, by Gauss-Newton from 270 m in front of the card
 * (the capture's eye-to-card distance).
 */
function solveEye(record: CardRecord, normal: Vec3): Vec3 {
  const tiles = record.tiles;
  const centroid = scale(
    tiles.reduce<Vec3>((acc, t) => add(acc, t.centre), [0, 0, 0]),
    1 / tiles.length,
  );
  let eye = add(centroid, scale(normal, 270));
  for (let iteration = 0; iteration < 50; iteration += 1) {
    // Normal equations J^T J dx = -J^T r for three unknowns.
    const jtj = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    const jtr = [0, 0, 0];
    for (const tile of tiles) {
      const d = sub(eye, tile.centre);
      const length = Math.hypot(d[0], d[1], d[2]);
      const u = scale(d, 1 / length);
      const v = dot3(normal, u);
      const residual = v - tile.ndotv;
      const gradient = scale(sub(normal, scale(u, v)), 1 / length);
      for (let i = 0; i < 3; i += 1) {
        jtr[i] = (jtr[i] ?? 0) + (gradient[i] ?? 0) * residual;
        for (let j = 0; j < 3; j += 1) {
          jtj[i * 3 + j] =
            (jtj[i * 3 + j] ?? 0) + (gradient[i] ?? 0) * (gradient[j] ?? 0);
        }
      }
    }
    const step = solve3(jtj, [-(jtr[0] ?? 0), -(jtr[1] ?? 0), -(jtr[2] ?? 0)]);
    eye = add(eye, step);
    if (Math.hypot(step[0], step[1], step[2]) < 1e-9) break;
  }
  return eye;
}

/** Cramer's rule for a 3 x 3 system (row-major). */
function solve3(m: readonly number[], b: Vec3): Vec3 {
  const a = (i: number): number => m[i] ?? 0;
  const det = (c0: Vec3, c1: Vec3, c2: Vec3): number => dot3(c0, cross(c1, c2));
  const col0: Vec3 = [a(0), a(3), a(6)];
  const col1: Vec3 = [a(1), a(4), a(7)];
  const col2: Vec3 = [a(2), a(5), a(8)];
  const d = det(col0, col1, col2);
  return [
    det(b, col1, col2) / d,
    det(col0, b, col2) / d,
    det(col0, col1, b) / d,
  ];
}

/** A Lave point with the view on the normal at the given NdotL. */
function lavePoint(
  bytes: Rgb,
  ndotl: number,
  gloss: number,
  decode: TileDecode = "srgb-map",
): CardPoint {
  const { diffuse } = sunLightFor([1, 1, 1]);
  return {
    bytes,
    decode,
    gammaCorrect: true,
    light: [Math.sqrt(1 - ndotl * ndotl), 0, ndotl],
    eye: [0, 0, 1],
    normal: [0, 0, 1],
    gloss,
    sunDiffuse: diffuse,
    ambient: ambientColourFor([1, 1, 1], diffuse, 0.1),
  };
}

function expectRgbClose(actual: Rgb, expected: Rgb, tolerance: number): void {
  for (const i of [0, 1, 2] as const) {
    expect(Math.abs(actual[i] - expected[i])).toBeLessThanOrEqual(tolerance);
  }
}

function add(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}
function sub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function scale(a: Vec3, k: number): Vec3 {
  return [a[0] * k, a[1] * k, a[2] * k];
}
function dot3(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
function cross(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}
function unit(a: Vec3): Vec3 {
  return scale(a, 1 / Math.hypot(a[0], a[1], a[2]));
}
