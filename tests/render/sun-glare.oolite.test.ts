// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Oolite's measured direct-vision glare reproduced from the formula and
 * Oolite's tone map (Phase 22.3 plan 16, WORLD-28; FIDELITY E-245).
 *
 * The owner measured the four screen corners of Oolite 1.93.1-255 in Lave
 * with the eye 10 sun radii from the sun (`tests/fixtures/oolite-reference/
 * sun-glare.json`, numbers only, with their provenance): seven shots, each in
 * two bloom states. Over black, Oolite's overlay leaves `disc x alpha` in the
 * HDR frame, and its final pass maps that with its ACESFilm and `pow(1/2.2)`
 * (`ooliteAcesFilm`, `ooliteEncode`). The expected values are Oolite's
 * measured numbers; the per-channel median of the four corners keeps the
 * `away-def` corner that holds a star from deciding a shot, and the 0.5 level
 * tolerance is Oolite's dither (`source.ditherMeanLevels`).
 *
 * A failure here is a contradiction between Wegolite's port and Oolite's
 * measured output: it goes to the orchestrator with the shot, the pass, both
 * values and the alpha, never to a wider tolerance.
 */

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";
import { z } from "zod";

import {
  PLAYER_SUN_GLARE_FILTER,
  sunGlareAlpha,
} from "../../src/render/bodies/sun-glare.js";
import { sunDiscColour } from "../../src/render/bodies/sun.js";
import { ooliteAcesFilm, ooliteEncode } from "../../src/render/oolite-output.js";
import {
  add,
  cross,
  normalizeVec,
  quatFromUnitVectors,
  rotate,
  scale,
  sub,
  vec,
} from "../../src/sim/math.js";
import { laveFixture } from "../helpers/lave.js";

/** A measured number: the exact string a JS number prints as. */
const MeasuredNumber = z
  .string()
  .refine(
    (text) => Number.isFinite(Number(text)) && String(Number(text)) === text,
    { message: "not the String(value) of a finite number" },
  );
const Rgb = z.tuple([MeasuredNumber, MeasuredNumber, MeasuredNumber]);
const Corners = z
  .object({ TL: Rgb, TR: Rgb, BL: Rgb, BR: Rgb })
  .strict();
const ShotName = z.enum([
  "away-def",
  "B-def",
  "A-def",
  "B-f1",
  "A-f1",
  "B-f0",
  "A-f0",
]);

const FixtureSchema = z
  .object({
    source: z
      .object({
        oolite: z.literal("1.93.1-255"),
        appimageSha256: z.string().regex(/^[0-9a-f]{64}$/),
        image: z.string().min(1),
        wrapperGitSha: z.string().min(1),
        measured: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        startUtc: z.string().min(1),
        endUtc: z.string().min(1),
        probe: z.string().min(1),
        system: z.literal("lave"),
        sunColor: Rgb,
        detailLevel: z.literal("DETAIL_LEVEL_EXTRAS"),
        sdrToneMapper: z.literal("OOSDR_TONEMAPPER_ACES"),
        fovValue: MeasuredNumber,
        window: z.string().regex(/^\d+x\d+$/),
        shipKey: z.string().min(1),
        defaultSunGlareFilter: MeasuredNumber,
        sunRadius: MeasuredNumber,
        coronaFlare: MeasuredNumber,
        sunDistanceRadii: MeasuredNumber,
        eye: z.string().min(1),
        viewOffset: Rgb,
        patch: z.string().min(1),
        ditherMeanLevels: MeasuredNumber,
        passes: z.object({ "1": z.string(), "2": z.string() }).strict(),
        note: z.string().min(1),
      })
      .strict(),
    shots: z
      .array(
        z
          .object({
            name: ShotName,
            sunOffAxisDeg: MeasuredNumber,
            sunGlareFilter: MeasuredNumber,
            passes: z.object({ "1": Corners, "2": Corners }).strict(),
          })
          .strict(),
      )
      .length(7),
  })
  .strict();

const fixture = FixtureSchema.parse(
  JSON.parse(
    readFileSync(
      new URL(
        "../fixtures/oolite-reference/sun-glare.json",
        import.meta.url,
      ),
      "utf8",
    ),
  ),
);

const { system, layout } = laveFixture();
const SUN = layout.sun.position;
const OUTWARD = normalizeVec(sub(layout.planet.position, SUN));
const TO_SUN = scale(OUTWARD, -1);
const PITCH_AXIS = normalizeVec(cross(TO_SUN, vec(0, 1, 0)));
/** Oolite's forward view offset (0, 7.25, 31) in Wegolite's frame. */
const FORE_VIEW_OFFSET = vec(0, 7.25, -31);

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length / 2;
  return ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

/**
 * Wegolite's alpha at a shot's geometry in its own Lave layout: the eye
 * `sunDistanceRadii` sun radii from the sun on the sun-to-planet line (the
 * layout's own sun radius: the formula reads the ratio), the view axis turned
 * the logged angle off the sun, and the ship the eye minus the fore view
 * offset (the distance factor is 1 at 10 radii either way). Oolite's float
 * filter 0.9700000286102295 is Wegolite's 0.97; 1 and 0 as written.
 */
function alphaFor(offAxisDeg: number, fixtureFilter: string): number {
  const radii = Number(fixture.source.sunDistanceRadii);
  const eye = add(SUN, scale(OUTWARD, radii * layout.sun.radius));
  const a = (offAxisDeg * Math.PI) / 180;
  const viewForward = add(
    scale(TO_SUN, Math.cos(a)),
    scale(PITCH_AXIS, Math.sin(a)),
  );
  const orientation = quatFromUnitVectors(vec(0, 0, -1), viewForward);
  const filter =
    fixtureFilter === fixture.source.defaultSunGlareFilter
      ? PLAYER_SUN_GLARE_FILTER
      : Number(fixtureFilter);
  return sunGlareAlpha({
    viewpoint: eye,
    viewForward,
    shipPosition: sub(eye, rotate(orientation, FORE_VIEW_OFFSET)),
    layout,
    filter,
    stationBox: undefined,
  });
}

describe("Oolite's measured glare corners, reproduced from the formula and Oolite's tone map", () => {
  it("parses the fixture of the owner's measurement, numbers only", () => {
    expect(fixture.shots.map((shot) => shot.name)).toEqual([
      "away-def",
      "B-def",
      "A-def",
      "B-f1",
      "A-f1",
      "B-f0",
      "A-f0",
    ]);
    expect(fixture.source.sunColor).toEqual(
      system.sun_color.slice(0, 3).map((c) => String(c)),
    );
  });

  const dither = Number(fixture.source.ditherMeanLevels);
  const disc = sunDiscColour(system.sun_color);

  for (const shot of fixture.shots) {
    for (const pass of ["1", "2"] as const) {
      it(`${shot.name}, pass ${pass}: the median corner is 255 x ooliteEncode(ooliteAcesFilm(disc x alpha)) + 0.5 within 0.5 level`, () => {
        const alpha = alphaFor(Number(shot.sunOffAxisDeg), shot.sunGlareFilter);
        const hdr = ooliteAcesFilm([
          disc[0] * alpha,
          disc[1] * alpha,
          disc[2] * alpha,
        ]);
        const corners = shot.passes[pass];
        const lines: string[] = [];
        for (const channel of [0, 1, 2] as const) {
          const predicted = 255 * ooliteEncode(hdr[channel]) + dither;
          const measured = median(
            [corners.TL, corners.TR, corners.BL, corners.BR].map((rgb) =>
              Number(rgb[channel]),
            ),
          );
          lines.push(
            `${String(channel)}: measured=${measured.toFixed(3)} predicted=${predicted.toFixed(3)} diff=${(measured - predicted).toFixed(3)}`,
          );
          expect(
            Math.abs(measured - predicted),
            `${shot.name} pass ${pass} channel ${String(channel)} alpha ${alpha.toExponential(6)}`,
          ).toBeLessThanOrEqual(dither);
        }
        console.log(
          `GLARE-SHOT ${shot.name} pass=${pass} alpha=${alpha.toExponential(6)} ${lines.join(" ")}`,
        );
      });
    }
  }
});
