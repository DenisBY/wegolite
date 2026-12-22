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
import { atmosphereCosThreshold } from "../../src/render/bodies/atmosphere";
import { generateNebulaQuads } from "../../src/render/bodies/nebulae";
import { srgbToLinear } from "../../src/render/color";
import {
  LAYERING_MAX_ERROR_LEVELS,
  MEASURED_CLOSEST_CONTRACT,
  MissingGpuReadingError,
  OUTPUT_ARCHITECTURE,
  architectureFor,
  layeringErrors,
  ooliteHdrForLevel,
  NoUnsaturatedLobePatchError,
  SPECULAR_TINT_DECISION,
  SPECULAR_TINT_ERROR_LEVELS,
  SPECULAR_TINT_RATIO,
  candidateDisplayedLevel,
  closestContract,
  ggxSpecular,
  lobeLevel,
  ooliteAcesFilm,
  ooliteAlbedo,
  ooliteDisplayedLevel,
  ooliteHdr,
  ooliteLobeStrength,
  observedLevel,
  orenNayarDiffuse,
  scoreCandidates,
  specularSweep,
  specularTintError,
  specularTintRatio,
  wegoliteEquationGap,
  wegoliteLevel,
  type CardPoint,
  type LayerCase,
  type LobePatch,
  type MeasuredCardPatch,
  type TileDecode,
  type Vec3,
} from "../../src/render/oolite-output";
import { ATMOSPHERE_DEPTH } from "../../src/sim/world/atmosphere";

/** Rule 1 (voted, plan 22.3-05 SUMMARY "The vote"): the per-channel tolerance floor and sd factor. */
const TOLERANCE_FLOOR_LEVELS = 2.0;
const TOLERANCE_SD_FACTOR = 2;

/** Rule 2 (voted): the tie margin in levels, resolved to the candidate with fewer free parameters. */
const TIE_LEVELS = 1.0;

/** Rule 3 (voted): S1 stands without a second vote when the tint error is at most this many levels. */
const SPECULAR_THRESHOLD_LEVELS = 10;

/**
 * The second vote (plan 22.3-05 SUMMARY "The specular decision"): above the
 * threshold the three models chose between S1 with the error recorded and the
 * S2 hook.
 */
const SPECULAR_VOTED_DECISION = "S2";

/**
 * The tile under the specular card's lobe patch: plan 22.3-01's reader aims the
 * camera at the grey-30 tile's centre and reads the screen-centre patch. Its
 * ambient term is the lobe patch's only non-specular light (Fresnel 1, kD 0).
 */
const SPECULAR_PATCH_TILE = "grey-30";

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

  it("should map an overflowed (infinite) half-float channel like the RGBA16F maximum 65504, never to NaN or black (WR-01)", () => {
    // Arrange: 65504 is the largest finite RGBA16F value; a brighter highlight
    // is stored as +Infinity in the scene buffer
    const cases: readonly { overflowed: Rgb; atMaximum: Rgb }[] = [
      {
        overflowed: [Infinity, Infinity, Infinity],
        atMaximum: [65504, 65504, 65504],
      },
      { overflowed: [Infinity, 0, 0], atMaximum: [65504, 0, 0] },
      { overflowed: [0.2, Infinity, 0.1], atMaximum: [0.2, 65504, 0.1] },
    ];

    for (const { overflowed, atMaximum } of cases) {
      // Act
      const mapped = ooliteAcesFilm(overflowed);

      // Assert
      expect(mapped).toEqual(ooliteAcesFilm(atMaximum));
      expect(mapped.every(Number.isFinite)).toBe(true);
    }
    expect(ooliteAcesFilm([Infinity, Infinity, Infinity])).toEqual([1, 1, 1]);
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

describe("Oolite's chain against every system's bloom-off card (O1, WORLD-23, WORLD-24)", () => {
  for (const system of ["oresri", "isence", "biramabi"]) {
    it(`should reproduce every ${system} bloom-off card tile patch, lit and shaded, under its own sun`, () => {
      // Arrange
      const patches = bloomOffCardPatches(loadFixture()).filter(
        (p) => p.system === system,
      );

      // Act
      const misses = toleranceMisses(patches);

      // Assert
      expect(patches).toHaveLength(5 * 8);
      expect(misses).toEqual([]);
    });
  }
});

describe("candidateDisplayedLevel", () => {
  it("should give Oolite's own curve for oolite-aces, whatever the parameter", () => {
    // Arrange
    const hdr: Rgb = [0.5, 0.25, 0.1];

    // Act
    const shown = candidateDisplayedLevel("oolite-aces", hdr, 123);

    // Assert
    const mapped = ooliteAcesFilm(hdr);
    expectRgbClose(
      shown,
      [
        255 * Math.pow(mapped[0], 1 / 2.2),
        255 * Math.pow(mapped[1], 1 / 2.2),
        255 * Math.pow(mapped[2], 1 / 2.2),
      ],
      1e-9,
    );
  });

  it("should give Three r187's ACES of linear 1.0 at exposure 1 as the browser drew it (226.38, plan 22.3-14's sun disc)", () => {
    // Act
    const shown = candidateDisplayedLevel("three-aces", [1, 1, 1], 1);

    // Assert
    expect(shown[0]).toBeCloseTo(226.38, 1);
  });

  it("should scale the whole HDR signal and encode sRGB once for calibrated-ldr", () => {
    // Arrange
    const hdr: Rgb = [srgbToLinear(128 / 255) / 2, 0.9, 0];

    // Act
    const shown = candidateDisplayedLevel("calibrated-ldr", hdr, 2);

    // Assert
    expect(shown[0]).toBeCloseTo(128, 9);
    expect(shown[1]).toBeCloseTo(255, 9);
    expect(shown[2]).toBe(0);
  });
});

describe("closestContract", () => {
  it("should pick the lowest mean absolute error", () => {
    // Act
    const winner = closestContract(
      [
        { contract: "calibrated-ldr", parameters: 1, meanAbsError: 16 },
        { contract: "three-aces", parameters: 1, meanAbsError: 3 },
        { contract: "oolite-aces", parameters: 0, meanAbsError: 4.5 },
      ],
      TIE_LEVELS,
    );

    // Assert
    expect(winner).toBe("three-aces");
  });

  it("should resolve a difference below the tie margin to the candidate with fewer free parameters", () => {
    // Act
    const winner = closestContract(
      [
        { contract: "calibrated-ldr", parameters: 1, meanAbsError: 16 },
        { contract: "three-aces", parameters: 1, meanAbsError: 3 },
        { contract: "oolite-aces", parameters: 0, meanAbsError: 3.9 },
      ],
      TIE_LEVELS,
    );

    // Assert
    expect(winner).toBe("oolite-aces");
  });
});

describe("scoreCandidates", () => {
  it("should score Oolite's curve 0 and Three's ACES at least 3.0 levels worse on the idealised grid of the plan-time predictions", () => {
    // Arrange: 8 tiles x 4 systems x 5 poses, view on the normal, gloss 0.5,
    // means = Oolite's level + the dither's 0.5 (255 where the model saturates).
    // The planner predicted about 5.06 levels for Three's ACES at p about 0.589
    // (not pinned: the refinement moves it by hundredths).
    const patches = idealisedGrid(loadFixture());

    // Act
    const scores = scoreCandidates(patches);

    // Assert
    const c = scoreOf(scores.candidates, "oolite-aces");
    const b = scoreOf(scores.candidates, "three-aces");
    expect(patches).toHaveLength(8 * 4 * 5);
    expect(c.meanAbsError).toBeLessThan(1e-9);
    expect(c.parameter).toBeNull();
    expect(b.meanAbsError - c.meanAbsError).toBeGreaterThanOrEqual(3.0);
    expect(scores.winner).toBe("oolite-aces");
  });

  it("should recover the scale of a calibrated-ldr display by its absolute-error fit", () => {
    // Arrange
    const patches = idealisedGrid(loadFixture()).map((patch) => ({
      ...patch,
      mean: addDither(
        candidateDisplayedLevel("calibrated-ldr", ooliteHdrOf(patch), 0.8),
      ),
    }));

    // Act
    const scores = scoreCandidates(patches);

    // Assert
    const a = scoreOf(scores.candidates, "calibrated-ldr");
    expect(a.parameter).toBeCloseTo(0.8, 4);
    expect(a.meanAbsError).toBeLessThan(0.01);
    expect(scores.winner).toBe("calibrated-ldr");
  });

  it("should elect MEASURED_CLOSEST_CONTRACT on the real fixture's bloom-off card", () => {
    // Act
    const scores = scoreCandidates(bloomOffCardPatches(loadFixture()));

    // Assert
    expect(scores.winner).toBe(MEASURED_CLOSEST_CONTRACT);
  });
});

describe("wegoliteLevel", () => {
  it("should read Oolite's Lambert hand levels for the BRDF-only part (pow 2.2 kept, Lambert)", () => {
    // Act
    const shown = wegoliteLevel(
      "card",
      "brdf",
      lavePoint([87, 87, 87], 0.7, 0.5),
    );

    // Assert
    expect(shown[0]).toBeCloseTo(177.46, 3);
  });

  it("should read the shipped contract near its calibration target, grey 87 at NdotL 0.7 at 190 from the sun, lifted by the ambient", () => {
    // Act
    const shown = wegoliteLevel(
      "shipped",
      "both",
      lavePoint([87, 87, 87], 0.7, 0.5),
    );

    // Assert
    expect(shown[0]).toBeGreaterThan(190);
    expect(shown[0]).toBeLessThan(192);
  });

  it("should draw the hull form darker than the card form by Three's (1 - F) on the direct term", () => {
    // Arrange
    const point = lavePoint([87, 87, 87], 1, 0.5);

    // Act
    const card = wegoliteLevel("card", "both", point);
    const hull = wegoliteLevel("hull", "both", point);

    // Assert
    expect(hull[0]).toBeLessThan(card[0] - 1);
  });
});

describe("wegoliteEquationGap", () => {
  it("should report every form and part against the real fixture, mean at most max", () => {
    // Act
    const gap = wegoliteEquationGap(bloomOffCardPatches(loadFixture()));

    // Assert
    const rows = [
      gap.card.both,
      gap.card.decode,
      gap.card.brdf,
      gap.hull.both,
      gap.hull.decode,
      gap.hull.brdf,
      gap.shipped.both,
    ];
    for (const row of rows) {
      expect(Number.isFinite(row.meanLevels)).toBe(true);
      expect(row.meanLevels).toBeLessThanOrEqual(row.maxLevels);
    }
    expect(gap.card.both.meanLevels).toBeGreaterThan(1);
  });
});

describe("ggxSpecular", () => {
  it("should give D / 4 = 1.27324 at gloss 0.5 with light, view and half vector on the normal", () => {
    // Act
    const lobe = ggxSpecular([0, 0, 1], [0, 0, 1], [0, 0, 1], [0, 0, 1], 0.5);

    // Assert
    expect(lobe).toBeCloseTo(0.0625 / (3.14159 * 0.0625 * 0.0625) / 4, 5);
  });
});

describe("the specular card (Section 5, rule 3)", () => {
  it("should reproduce every unsaturated bloom-off lobe patch with Oolite's GGX lobe at Fresnel 1 and no fitted strength", () => {
    // Arrange
    const { patches, light } = biramabiLobes(loadFixture());
    const unsaturated = patches.filter((p) =>
      p.mean.every((m) => observedLevel(m) <= 240),
    );

    // Act
    const misses = unsaturated.flatMap((patch) => {
      const model = lobeLevel(patch, light.specular);
      return ([0, 1, 2] as const).filter(
        (c) =>
          Math.abs(observedLevel(patch.mean[c]) - model[c]) >
          Math.max(TOLERANCE_FLOOR_LEVELS, TOLERANCE_SD_FACTOR * patch.sd[c]),
      );
    });

    // Assert
    expect(unsaturated.length).toBeGreaterThanOrEqual(2);
    expect(misses).toEqual([]);
  });

  it("should report the largest difference over the unsaturated patches, not the brightest patch's", () => {
    // Arrange: Biramabi's colours, one bright unsaturated lobe (3.2) and one mid lobe (0.5)
    const light = sunLightFor([0.209416, 0.744733, 0.822418]);
    const bright = syntheticLobe("bright", 3.2, light.specular);
    const mid = syntheticLobe("mid", 0.5, light.specular);

    // Act
    const tint = specularTintError([bright, mid], light);

    // Assert
    expect(tint.atPose).toBe("mid");
    expect(tint.brightestPose).toBe("bright");
    expect(tint.errorLevels).toBeGreaterThan(tint.brightestLevels);
  });

  it("should refuse to decide when every lobe patch has a channel above 240", () => {
    // Arrange
    const light = sunLightFor([0.209416, 0.744733, 0.822418]);
    const saturated = syntheticLobe("spec-00", 13, light.specular);

    // Act and Assert
    expect(() => specularTintError([saturated], light)).toThrow(
      NoUnsaturatedLobePatchError,
    );
  });

  it("should record SPECULAR_TINT_ERROR_LEVELS and SPECULAR_TINT_RATIO as the specular computation gives them", () => {
    // Arrange
    const { patches, light } = biramabiLobes(loadFixture());

    // Act
    const tint = specularTintError(patches, light);
    const ratio = specularTintRatio(light);

    // Assert
    expect(
      Math.abs(tint.errorLevels - SPECULAR_TINT_ERROR_LEVELS),
    ).toBeLessThan(0.01);
    expect(Math.abs(ratio - SPECULAR_TINT_RATIO)).toBeLessThan(0.01);
  });

  it("should sweep the validated lobe at least as high as the sampled patches (the voted rule-3 counter)", () => {
    // Arrange
    const { patches, light, ndotl, ambient, albedo } =
      biramabiLobes(loadFixture());

    // Act
    const tint = specularTintError(patches, light);
    const sweep = specularSweep({ light, ndotl, gloss: 0.5, ambient, albedo });

    // Assert
    expect(sweep.offsetMaxLevels).toBeGreaterThanOrEqual(
      tint.errorLevels - 1e-9,
    );
    expect(sweep.strengthMaxLevels).toBeGreaterThanOrEqual(
      tint.errorLevels - 0.05,
    );
  });

  it("should refuse by name a lobe too glossy to sweep instead of hanging (code review IN-14)", () => {
    // Arrange: gloss 0.99 peaks near 1e8, about 2e10 steps of 0.005.
    const { light, ndotl, ambient, albedo } = biramabiLobes(loadFixture());

    // Act / Assert
    expect(() =>
      specularSweep({ light, ndotl, gloss: 0.99, ambient, albedo }),
    ).toThrow(/specularSweep.*SPECULAR_SWEEP_MAX_STEPS/);
  });

  it("should declare SPECULAR_TINT_DECISION as rule 3 and the second vote decided it", () => {
    // Arrange
    const { patches, light, ndotl, ambient, albedo } =
      biramabiLobes(loadFixture());

    // Act
    const tint = specularTintError(patches, light);
    const sweep = specularSweep({ light, ndotl, gloss: 0.5, ambient, albedo });
    const withinThreshold =
      tint.errorLevels <= SPECULAR_THRESHOLD_LEVELS &&
      Math.max(sweep.offsetMaxLevels, sweep.strengthMaxLevels) <=
        SPECULAR_THRESHOLD_LEVELS;

    // Assert
    expect(SPECULAR_TINT_DECISION).toBe(
      withinThreshold ? "S1" : SPECULAR_VOTED_DECISION,
    );
  });
});

describe("the decision record", () => {
  it("prints the decision record for the SUMMARY", () => {
    // Arrange
    const fixture = loadFixture();
    const patches = bloomOffCardPatches(fixture);
    const {
      patches: lobes,
      light,
      ndotl,
      ambient,
      albedo,
    } = biramabiLobes(fixture);

    // Act
    const scores = scoreCandidates(patches);
    const gap = wegoliteEquationGap(patches);
    const tint = specularTintError(lobes, light);
    const ratio = specularTintRatio(light);
    const sweep = specularSweep({ light, ndotl, gloss: 0.5, ambient, albedo });
    const decision =
      tint.errorLevels <= SPECULAR_THRESHOLD_LEVELS &&
      Math.max(sweep.offsetMaxLevels, sweep.strengthMaxLevels) <=
        SPECULAR_THRESHOLD_LEVELS
        ? "S1"
        : SPECULAR_VOTED_DECISION;
    const lines: string[] = [];
    for (const contract of [
      "calibrated-ldr",
      "three-aces",
      "oolite-aces",
    ] as const) {
      const s = scoreOf(scores.candidates, contract);
      lines.push(
        `TONE-SCORE contract=${contract} parameter=${s.parameter === null ? "none" : s.parameter.toPrecision(6)} meanAbsError=${s.meanAbsError.toFixed(3)} maxError=${s.maxError.toFixed(3)} patches=${patches.length}`,
      );
    }
    lines.push(
      `TONE-WINNER rule=lowest-mean-abs-error tieLevels=${TIE_LEVELS.toFixed(3)} winner=${scores.winner} constant=${MEASURED_CLOSEST_CONTRACT}`,
    );
    for (const [form, parts] of [
      ["card", ["both", "decode", "brdf"]],
      ["hull", ["both", "decode", "brdf"]],
      ["shipped", ["both"]],
    ] as const) {
      for (const part of parts) {
        const row = gapRow(gap, form, part);
        lines.push(
          `TONE-GAP form=${form} part=${part} meanLevels=${row.meanLevels.toFixed(3)} maxLevels=${row.maxLevels.toFixed(3)}`,
        );
      }
    }
    lines.push(
      `TONE-SPECULAR errorLevels=${tint.errorLevels.toFixed(3)} atPatch=${tint.atPose} brightestLevels=${tint.brightestLevels.toFixed(3)} ratio=${ratio.toFixed(3)} threshold=${SPECULAR_THRESHOLD_LEVELS.toFixed(3)} decision=${decision} constant=${SPECULAR_TINT_DECISION}`,
    );
    for (const line of lines) console.info(line);
    console.info(
      `SPEC-SWEEP offsetMaxLevels=${sweep.offsetMaxLevels.toFixed(3)} atOffsetDeg=${sweep.offsetAtDeg.toFixed(0)} strengthMaxLevels=${sweep.strengthMaxLevels.toFixed(3)} atStrength=${sweep.strengthAt.toFixed(3)} brightestPose=${tint.brightestPose}`,
    );

    // Assert
    expect(lines.filter((l) => l.startsWith("TONE-SCORE "))).toHaveLength(3);
    expect(lines).toHaveLength(12);
    expect(scores.winner).toBe(MEASURED_CLOSEST_CONTRACT);
    expect(decision).toBe(SPECULAR_TINT_DECISION);
  });
});

/**
 * Rule 4's inputs (voted, plan 22.3-05 SUMMARY "The vote"): the cost bound,
 * plan 22.3-14's functional result and SwiftShader cost ratio (22.3-14
 * SUMMARY, "Functional (with the counter handling)": 23 of 23 specs and the
 * Firefox smoke passed, no route failure; "Synchronised cost": pooled medians
 * 119.2 / 53.9 ms = 2.21), and this plan's GPU ratio (22.3-05 SUMMARY, "GPU
 * reading": pooled medians 1.600 / 1.500 ms on an NVIDIA GeForce RTX 4060
 * through D3D12 = 1.067). The literal certifies the route on plan 22.3-14's
 * wave-1 frame; plan 22.3-15 reruns the specs on the shipped frame and, on a
 * voted fallback, rewrites FUNCTIONAL_PASS citing its own SUMMARY.
 */
const COST_BOUND = 2.0;
const FUNCTIONAL_PASS = true;
const SWIFTSHADER_COST_RATIO = 2.21;
const GPU_COST_RATIO: number | null = 1.067;

describe("layeringErrors", () => {
  it("should find no difference for a single additive layer over black (rule P is exact there)", () => {
    // Act
    const [result] = layeringErrors([
      {
        name: "one",
        illustrative: false,
        background: [0, 0, 0],
        layers: [{ colour: [0.3, 0.2, 0.1], alpha: 0.5, blend: "additive" }],
      },
    ]);

    // Assert
    expect(result?.maxDiff).toBeCloseTo(0, 9);
  });

  it("should read four additive layers of 0.03 at 69.2 in the frame pass and 100.7 per material", () => {
    // Arrange
    const layer = {
      colour: [0.03, 0.03, 0.03] as Rgb,
      alpha: 1,
      blend: "additive" as const,
    };

    // Act
    const [result] = layeringErrors([
      {
        name: "four",
        illustrative: false,
        background: [0, 0, 0],
        layers: [layer, layer, layer, layer],
      },
    ]);

    // Assert
    expect(result?.framePass[0]).toBeCloseTo(69.2, 1);
    expect(result?.perMaterial[0]).toBeCloseTo(100.7, 1);
  });

  it("should read a (1, 1, 0.25) flasher over the grey whose level is 150 at (219.9, 216.8, 190.3) against (255, 255, 255)", () => {
    // Arrange
    const grey = ooliteHdrForLevel([150, 150, 150]);

    // Act
    const [result] = layeringErrors([
      {
        name: "flasher",
        illustrative: true,
        background: grey,
        layers: [{ colour: [1, 1, 0.25], alpha: 1, blend: "additive" }],
      },
    ]);

    // Assert
    expectRgbClose(result?.framePass ?? [0, 0, 0], [219.9, 216.8, 190.3], 0.05);
    expectRgbClose(result?.perMaterial ?? [0, 0, 0], [255, 255, 255], 1e-9);
  });

  it("should give LAYERING_MAX_ERROR_LEVELS as the largest difference over the cases Wegolite draws", () => {
    // Act
    const results = layeringErrors(wegoliteLayerCases(loadFixture()));

    // Assert
    expect(results.map((r) => r.name)).toEqual([
      "nebula-overlap",
      "explosion-overlap",
      "flasher-over-hull",
      "atmosphere-over-planet",
      "dust-over-card",
    ]);
    expect(
      Math.abs(
        Math.max(...results.map((r) => r.maxDiff)) - LAYERING_MAX_ERROR_LEVELS,
      ),
    ).toBeLessThan(0.01);
    expect(results.filter((r) => r.illustrative).map((r) => r.name)).toEqual([
      "flasher-over-hull",
      "dust-over-card",
    ]);
  });
});

describe("ooliteHdrForLevel", () => {
  it("should invert Oolite's curve on a coloured level", () => {
    // Arrange
    const target: Rgb = [65.0, 88.1, 76.9];

    // Act
    const hdr = ooliteHdrForLevel(target);

    // Assert
    const back = candidateDisplayedLevel("oolite-aces", hdr, 0);
    expectRgbClose(back, target, 1e-6);
  });
});

describe("architectureFor", () => {
  it("architectureFor keeps the HDR buffer when the HDR arm passes and its SwiftShader cost is within the bound", () => {
    expect(
      architectureFor({
        functionalPass: true,
        costRatio: 1.5,
        gpuCostRatio: null,
        costBound: COST_BOUND,
      }),
    ).toBe("hdr-buffer");
  });

  it("architectureFor keeps the HDR buffer when SwiftShader exceeds the bound but the GPU does not", () => {
    expect(
      architectureFor({
        functionalPass: true,
        costRatio: 2.5,
        gpuCostRatio: 1.2,
        costBound: COST_BOUND,
      }),
    ).toBe("hdr-buffer");
  });

  it("architectureFor falls back to per-material when the GPU agrees with SwiftShader above the bound", () => {
    expect(
      architectureFor({
        functionalPass: true,
        costRatio: 2.5,
        gpuCostRatio: 2.5,
        costBound: COST_BOUND,
      }),
    ).toBe("per-material");
  });

  it("architectureFor falls back to per-material on a functional failure of the HDR arm", () => {
    expect(
      architectureFor({
        functionalPass: false,
        costRatio: 1.5,
        gpuCostRatio: null,
        costBound: COST_BOUND,
      }),
    ).toBe("per-material");
  });

  it("architectureFor refuses to decide on a SwiftShader ratio above the bound without a GPU reading", () => {
    expect(() =>
      architectureFor({
        functionalPass: true,
        costRatio: 2.5,
        gpuCostRatio: null,
        costBound: COST_BOUND,
      }),
    ).toThrow(MissingGpuReadingError);
  });
});

describe("the output architecture", () => {
  it("should declare OUTPUT_ARCHITECTURE as rule 4 gives it on the recorded inputs", () => {
    expect(OUTPUT_ARCHITECTURE).toBe(
      architectureFor({
        functionalPass: FUNCTIONAL_PASS,
        costRatio: SWIFTSHADER_COST_RATIO,
        gpuCostRatio: GPU_COST_RATIO,
        costBound: COST_BOUND,
      }),
    );
  });

  it("prints the architecture record for the SUMMARY", () => {
    // Arrange
    const cases = wegoliteLayerCases(loadFixture());

    // Act
    const results = layeringErrors(cases);
    const outcome = architectureFor({
      functionalPass: FUNCTIONAL_PASS,
      costRatio: SWIFTSHADER_COST_RATIO,
      gpuCostRatio: GPU_COST_RATIO,
      costBound: COST_BOUND,
    });
    const rgb = (c: Rgb): string => c.map((x) => x.toFixed(1)).join(",");
    const lines = results.map(
      (r) =>
        `TONE-LAYERING case=${r.name} illustrative=${String(r.illustrative)} framePass=${rgb(r.framePass)} perMaterial=${rgb(r.perMaterial)} maxDiff=${r.maxDiff.toFixed(3)}`,
    );
    lines.push(
      `TONE-ARCHITECTURE functionalPass=${FUNCTIONAL_PASS ? "yes" : "no"} costRatio=${SWIFTSHADER_COST_RATIO.toFixed(3)} gpuCostRatio=${GPU_COST_RATIO === null ? "none" : GPU_COST_RATIO.toFixed(3)} costBound=${COST_BOUND.toFixed(3)} layeringMaxLevels=${LAYERING_MAX_ERROR_LEVELS.toFixed(3)} outcome=${outcome} constant=${OUTPUT_ARCHITECTURE}`,
    );
    for (const line of lines) console.info(line);

    // Assert
    expect(lines).toHaveLength(6);
    expect(outcome).toBe(OUTPUT_ARCHITECTURE);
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
  specular: z.array(
    z.object({
      system: str,
      pose: str,
      bloom: z.enum(["on", "off"]),
      ndotl: num,
      ndotv: num,
      halfAngleDeg: num,
      mean: triple,
      sd: triple,
    }),
  ),
  scene: z.array(
    z.object({
      point: str,
      system: str,
      bloom: z.enum(["on", "off"]),
      mean: triple,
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

/** The idealised grid of the plan-time predictions, its means Oolite's own levels plus the dither. */
function idealisedGrid(fixture: Fixture): MeasuredCardPatch[] {
  const out: MeasuredCardPatch[] = [];
  for (const system of fixture.systems) {
    const { diffuse } = sunLightFor(system.sunColor);
    const ambient = ambientColourFor(
      system.sunColor,
      diffuse,
      system.ambientLevel,
    );
    for (const tile of fixture.tiles) {
      for (const ndotl of [1, 0.7, 0.4, 0.15, -0.5]) {
        const point: CardPoint = {
          bytes: tile.byte,
          decode: tile.decode,
          gammaCorrect: true,
          light: [Math.sqrt(1 - ndotl * ndotl), 0, ndotl],
          eye: [0, 0, 1],
          normal: [0, 0, 1],
          gloss: 0.5,
          sunDiffuse: diffuse,
          ambient,
        };
        out.push({
          point,
          mean: addDither(ooliteDisplayedLevel(point)),
          sd: [0, 0, 0],
        });
      }
    }
  }
  return out;
}

/** The mean a patch of this exact level would read: the dither adds half a level, except at 255. */
function addDither(level: Rgb): Rgb {
  const one = (x: number): number => (x >= 255 ? 255 : x + 0.5);
  return [one(level[0]), one(level[1]), one(level[2])];
}

function ooliteHdrOf(patch: MeasuredCardPatch): Rgb {
  return ooliteHdr(patch.point);
}

function scoreOf<T extends { readonly contract: string }>(
  candidates: readonly T[],
  contract: string,
): T {
  const found = candidates.find((c) => c.contract === contract);
  if (found === undefined) throw new Error(`no ${contract} score`);
  return found;
}

function gapRow(
  gap: ReturnType<typeof wegoliteEquationGap>,
  form: "card" | "hull" | "shipped",
  part: "both" | "decode" | "brdf",
): { meanLevels: number; maxLevels: number } {
  if (form === "shipped") return gap.shipped.both;
  return gap[form][part];
}

/**
 * Biramabi's bloom-off lobe patches of the white-specular card, each with its
 * GGX strength from the record's NdotL, NdotV and half angle: the light lies in
 * the x-z plane, and the view's azimuth about the normal is the one that gives
 * the recorded half angle (GGX reads only those three cosines). A record whose
 * three angles admit no view fails loudly.
 */
function biramabiLobes(fixture: Fixture): {
  patches: LobePatch[];
  light: { diffuse: Rgb; specular: Rgb };
  ndotl: number;
  ambient: Rgb;
  albedo: Rgb;
} {
  const system = fixture.systems.find((s) => s.key === "biramabi");
  const tile = fixture.tiles.find((t) => t.name === SPECULAR_PATCH_TILE);
  if (system === undefined || tile === undefined) {
    throw new Error("no Biramabi system or grey-30 tile");
  }
  const light = sunLightFor(system.sunColor);
  const ambient = ambientColourFor(
    system.sunColor,
    light.diffuse,
    system.ambientLevel,
  );
  const albedo = ooliteAlbedo({
    bytes: tile.byte,
    decode: tile.decode,
    gammaCorrect: fixture.source.gammaCorrect === "on",
  });
  const records = fixture.specular.filter(
    (r) => r.system === "biramabi" && r.bloom === "off",
  );
  const normal: Vec3 = [0, 0, 1];
  const patches = records.map((record): LobePatch => {
    const cosL = Math.min(1, record.ndotl);
    const cosV = Math.min(1, record.ndotv);
    const sinL = Math.sqrt(1 - cosL * cosL);
    const sinV = Math.sqrt(1 - cosV * cosV);
    const cosH = Math.cos((record.halfAngleDeg * Math.PI) / 180);
    // n.h = (cosL + cosV) / |l + v| fixes l.v, and so the view's azimuth.
    const ldotv = ((cosL + cosV) / cosH) ** 2 / 2 - 1;
    const cosPhi = sinV < 1e-9 ? 1 : (ldotv - cosL * cosV) / (sinL * sinV);
    if (Math.abs(cosPhi) > 1 + 1e-3) {
      throw new Error(`no view fits ${record.pose}'s three angles`);
    }
    const phi = Math.acos(Math.max(-1, Math.min(1, cosPhi)));
    const l: Vec3 = [sinL, 0, cosL];
    const eye: Vec3 = [sinV * Math.cos(phi), sinV * Math.sin(phi), cosV];
    return {
      pose: record.pose,
      strength: ooliteLobeStrength(l, normal, eye, 0.5),
      ambient,
      albedo,
      mean: record.mean,
      sd: record.sd,
    };
  });
  const first = records[0];
  if (first === undefined) throw new Error("no Biramabi lobe records");
  return { patches, light, ndotl: first.ndotl, ambient, albedo };
}

/** A lobe patch whose mean is exactly the model's level under the given tint (no ambient). */
function syntheticLobe(pose: string, strength: number, tint: Rgb): LobePatch {
  const base = {
    pose,
    strength,
    ambient: [0, 0, 0] as const,
    albedo: [0, 0, 0] as const,
  };
  return { ...base, mean: addDither(lobeLevel(base, tint)), sd: [0, 0, 0] };
}

/** Lave's compiled record fields the layering cases read (`src/content/generated/systems/g0.json`, id 7). */
const LAVE = {
  skyNBlurs: 129,
  randomSeed: "56 173 156 20 29 21",
  /** `planetRadius = system.radiusKm * 10` (`src/sim/world/layout.ts:150`), radiusKm 4116. */
  planetRadius: 41_160,
  airColor: [0, 0, 1] as Rgb,
  airColorMixRatio: 0.5,
  airDensity: 0.75,
};

/** A bloom-off scene point's observed level in Lave (rule 1). */
function laveSceneLevel(fixture: Fixture, point: string): Rgb {
  const record = fixture.scene.find(
    (s) => s.point === point && s.system === "lave" && s.bloom === "off",
  );
  if (record === undefined) throw new Error(`no Lave bloom-off ${point}`);
  return [
    observedLevel(record.mean[0]),
    observedLevel(record.mean[1]),
    observedLevel(record.mean[2]),
  ];
}

/**
 * The brightest sky point of Lave's nebulae: the quad centre covered by the
 * most quad colour (`generateNebulaQuads`; a cluster's quads share a
 * direction, `SHUFFLE` 3.3e-6, `src/render/bodies/nebulae.ts:65`), each quad
 * at its colour times the texture's peak 1 and Oolite's gain 1 (Oolite adds
 * the quads into its HDR frame; Wegolite's `NEBULA_DISPLAY_GAIN` was a
 * display-space stand-in of 3 until plan 22.3-08 re-derived it to Oolite's 1).
 */
function laveNebulaLayers(): Rgb[] {
  const quads = generateNebulaQuads(LAVE.skyNBlurs, LAVE.randomSeed);
  const contains = (
    quad: (typeof quads)[number],
    p: { x: number; y: number; z: number },
  ): boolean => {
    const [c0, c1, , c3] = quad.corners;
    const vj: Vec3 = [c1.x - c0.x, c1.y - c0.y, c1.z - c0.z];
    const vi: Vec3 = [c3.x - c0.x, c3.y - c0.y, c3.z - c0.z];
    const d: Vec3 = [p.x - c0.x, p.y - c0.y, p.z - c0.z];
    const s = dot3(d, vj) / dot3(vj, vj);
    const t = dot3(d, vi) / dot3(vi, vi);
    const off = sub(d, add(scale(vj, s), scale(vi, t)));
    return (
      s >= 0 &&
      s <= 1 &&
      t >= 0 &&
      t <= 1 &&
      Math.hypot(...off) < Math.sqrt(dot3(vi, vi))
    );
  };
  let best: Rgb[] = [];
  let bestSum = -1;
  for (const quad of quads) {
    const centre = {
      x: quad.corners.reduce((a, c) => a + c.x, 0) / 4,
      y: quad.corners.reduce((a, c) => a + c.y, 0) / 4,
      z: quad.corners.reduce((a, c) => a + c.z, 0) / 4,
    };
    const covering = quads
      .filter((q) => contains(q, centre))
      .map((q) => q.color);
    const sum = covering.reduce((a, c) => a + c[0] + c[1] + c[2], 0);
    if (sum > bestSum) {
      bestSum = sum;
      best = covering;
    }
  }
  return best;
}

/**
 * The five layered points Wegolite draws, each value read in the file named
 * beside it (plan 22.3-05 Task 3):
 * - nebula-overlap: Lave's brightest nebula point, additive, over black space;
 * - explosion-overlap: three cloud particles at the peak colour (1, 1, 1)
 *   (`explosions.ts:652-661`, every channel at most `brightness` 1) and the
 *   cloud's start alpha 0.85 (`src/content/generated/explosions.json`,
 *   `explosions.ts:722`), additive with source alpha, over black;
 * - flasher-over-hull (illustrative: the hull inherits the BRDF gap): a
 *   flasher of colour (1, 1, 0.25) (Oolite's HSB yellow with the saturation
 *   x 0.75, `tests/render/flashers.test.ts:76`) at brightness 1, additive, over
 *   the HDR value that reproduces the fixture's bloom-off Lave `coriolis-lit`
 *   level;
 * - atmosphere-over-planet: the limb at the rim threshold, fully lit, colour
 *   `light x mix(light, air, ratio) x 1` with `light = (0.85, 0.85, 1) x 1.035`
 *   and opacity `fresnel^0.8`, `fresnel = (1 - c (1 - density))^5`
 *   (`src/render/shaders/atmosphere.glsl.ts:92, 109-121`, `c` the rim
 *   threshold of `atmosphereCosThreshold`), normal blend over the HDR value of
 *   the fixture's bloom-off Lave `planet-land` level;
 * - dust-over-card (illustrative: the mote is white, while plan 22.3-12 makes
 *   the dust colour per system): a white mote at alpha 0.8, normal blend, over
 *   the grey-220 card tile's HDR value lit at NdotL 1 under Lave.
 */
function wegoliteLayerCases(fixture: Fixture): LayerCase[] {
  const c = atmosphereCosThreshold(LAVE.planetRadius + ATMOSPHERE_DEPTH);
  const fresnel = Math.pow(1 - c * (1 - LAVE.airDensity), 5);
  const light: Rgb = [0.85 * 1.035, 0.85 * 1.035, 1 * 1.035];
  const mix = (i: 0 | 1 | 2): number =>
    light[i] * (1 - LAVE.airColorMixRatio) +
    LAVE.airColor[i] * LAVE.airColorMixRatio;
  const limb: Rgb = [light[0] * mix(0), light[1] * mix(1), light[2] * mix(2)];
  const particle = {
    colour: [1, 1, 1] as Rgb,
    alpha: 0.85,
    blend: "additive" as const,
  };
  return [
    {
      name: "nebula-overlap",
      illustrative: false,
      background: [0, 0, 0],
      layers: laveNebulaLayers().map((colour) => ({
        colour,
        alpha: 1,
        blend: "additive" as const,
      })),
    },
    {
      name: "explosion-overlap",
      illustrative: false,
      background: [0, 0, 0],
      layers: [particle, particle, particle],
    },
    {
      name: "flasher-over-hull",
      illustrative: true,
      background: ooliteHdrForLevel(laveSceneLevel(fixture, "coriolis-lit")),
      layers: [{ colour: [1, 1, 0.25], alpha: 1, blend: "additive" }],
    },
    {
      name: "atmosphere-over-planet",
      illustrative: false,
      background: ooliteHdrForLevel(laveSceneLevel(fixture, "planet-land")),
      layers: [
        { colour: limb, alpha: Math.pow(fresnel, 0.8), blend: "normal" },
      ],
    },
    {
      name: "dust-over-card",
      illustrative: true,
      background: ooliteHdr(lavePoint([220, 220, 220], 1, 0.5)),
      layers: [{ colour: [1, 1, 1], alpha: 0.8, blend: "normal" }],
    },
  ];
}
