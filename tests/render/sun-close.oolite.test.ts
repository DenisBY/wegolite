// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The close-range sun captures of Oolite 1.93.1-255, checked against their
 * own rule (Phase 28 plan 01, WORLD-29, D-09).
 *
 * `tests/fixtures/oolite-reference/sun-close.json` holds numbers only, read
 * from headless Oolite's shots by `tools/oolite-reference/sun-close/
 * read-captures.ts` with the estimator of `reading.ts` (README "Close-range
 * sun measurement (Phase 28)"): per pose the held camera, the sessions with
 * their shot times, the counted cells and bins, the disc edge and the
 * background. This file checks the fixture's shape and the reader against
 * Oolite alone: each measured disc edge lies within its 2 px tolerance angle
 * of Oolite's analytic ring-0 angle atan(R d / (d^2 - R^2)). No Wegolite
 * prediction is read here.
 *
 * A failure here is a contradiction between the fixture and its own rule; it
 * is answered by a new capture or a model-consensus rule change, never by a
 * wider tolerance.
 */

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";
import { z } from "zod";

import { SUN_CLOSE_RULE } from "../../tools/oolite-reference/sun-close/reading.js";

const DEGREE = Math.PI / 180;

const Finite = z.number().refine(Number.isFinite, "not a finite number");
const Count = z.number().int().nonnegative();
const Vector = z.tuple([Finite, Finite, Finite]);
const Level = Finite.min(0).max(255);
const Spread = Finite.nonnegative();
const Levels = z.tuple([Level, Level, Level]);
const Spreads = z.tuple([Spread, Spread, Spread]);
const Correlations = z.tuple([
  Finite.min(0).max(0.9),
  Finite.min(0).max(0.9),
  Finite.min(0).max(0.9),
]);

const Session = z
  .object({
    session: z.string().regex(/^[a-z]+-\d+$/),
    frames: Count,
    rejectedShots: Count,
    gameRate: Finite,
    meanFrameSeconds: Finite.positive(),
    maxFrameGameSeconds: Finite,
    frameGameSeconds: z.array(Finite.nonnegative()),
  })
  .strict();

/** A counted cell: bin, sector, then M_c, SE_c and sd_c per channel. */
const Cell = z.tuple([
  Count,
  Count.max(23),
  Level,
  Level,
  Level,
  Spread,
  Spread,
  Spread,
  Spread,
  Spread,
  Spread,
]);

const Bin = z
  .object({
    bin: Count,
    sectors: Count.min(2).max(24),
    mean: Levels,
    se: Spreads,
    sessions: z
      .array(
        z
          .object({
            n: Count,
            mean: Levels,
            sd: Spreads,
            rho1: Correlations,
          })
          .strict(),
      )
      .min(1),
  })
  .strict();

const Pose = z
  .object({
    name: z.string().regex(/^[A-Za-z0-9_-]+$/),
    system: z.string().min(1),
    eyeRadii: Finite.gt(1),
    sunRadius: Finite.positive(),
    coronaFlare: Finite.positive(),
    coronaHues: Finite.min(0).max(1),
    coronaShimmer: Finite.min(0).max(1),
    pose: z
      .object({
        eye: Vector,
        ship: Vector,
        sun: Vector,
        right: Vector,
        up: Vector,
        forward: Vector,
        viewOffset: Vector,
        planet: Vector,
        planetRadius: Finite.positive(),
        station: Vector,
        stationRadius: Finite.positive(),
      })
      .strict(),
    sessions: z.array(Session).min(1),
    cells: z.array(Cell),
    bins: z.array(Bin),
    discEdge: z
      .object({
        analyticDegrees: Finite,
        measuredDegrees: Finite,
        toleranceDegrees: Finite.positive(),
        sectors: Count.min(2),
        frames: Count.min(1),
        framesWithoutEdge: Count,
      })
      .strict()
      .nullable(),
    backgroundCutDegrees: Finite,
    background: Levels.nullable(),
    backgroundSe: Spreads.nullable(),
    backgroundBins: Count,
  })
  .strict();

const SunCloseFixture = z
  .object({
    source: z
      .object({
        oolite: z.literal("1.93.1-255"),
        appimageSha256: z.string().regex(/^[0-9a-f]{64}$/),
        renderer: z.string().min(1),
        measured: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        probe: z.literal("wegolite-sun-close 0.1.0"),
        window: z.tuple([z.literal(1280), z.literal(720)]),
        fovValue: z.literal(57.2),
        detailLevel: z.literal("DETAIL_LEVEL_EXTRAS"),
        sdrToneMapper: z.literal("OOSDR_TONEMAPPER_ACES"),
        bloom: z.string().min(1),
        sunGlareFilter: z.literal(1),
        nebulaMultiplier: z.number(),
        holdSeconds: z.literal(60),
        frameSpacing: z.string().min(1),
        notCommitted: z.string().min(1),
        sessions: z
          .array(
            z
              .object({
                session: z.string().regex(/^[a-z]+-\d+$/),
                system: z.string().min(1),
                systemId: z.string().regex(/^g\d+-s\d+$/),
                runDirectory: z.string().min(1),
                probeDirectory: z.string().min(1),
                start_utc: z
                  .string()
                  .regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/),
                image: z.string().min(1),
                imageId: z.string().regex(/^sha256:[0-9a-f]{64}$/),
                wrapperGitSha: z.string().min(1),
                wrapperToolTree: z.enum(["clean", "dirty"]),
                sunColor: z.array(Finite).length(4),
                bloomCheck: z.object({ on: Levels, off: Levels }).strict(),
              })
              .strict(),
          )
          .min(1),
      })
      .strict(),
    rule: z.record(z.string(), z.unknown()),
    poses: z.array(Pose).min(1),
    artefactAudit: z.array(z.unknown()),
  })
  .strict();

const fixture = SunCloseFixture.parse(
  JSON.parse(
    readFileSync(
      new URL("../fixtures/oolite-reference/sun-close.json", import.meta.url),
      "utf8",
    ),
  ),
);

/** The counted frames a pose needs in every session. */
const MIN_FRAMES_PER_SESSION = 12;
/** Oolite's `MINIMUM_GAME_TICK`: no frame callback receives a longer delta. */
const MAX_FRAME_GAME_SECONDS = 0.25;
/** The largest angle 2 px can subtend: at the window's centre, 2 / f radians. */
const MAX_EDGE_TOLERANCE_DEGREES = (2 * Math.tan(28.6 * DEGREE)) / 640 / DEGREE;

describe("the close-range sun fixture's source", () => {
  it("should carry the rule reading.ts holds", () => {
    expect(fixture.rule).toEqual(SUN_CLOSE_RULE);
  });

  it("should record that Oolite's nebulae were off", () => {
    expect(fixture.source.nebulaMultiplier).toBe(0);
  });

  it("should show bloom going off in every session: at least 3 levels on some channel", () => {
    for (const session of fixture.source.sessions) {
      const drop = session.bloomCheck.on.map(
        (level, channel) => level - (session.bloomCheck.off[channel] ?? NaN),
      );
      expect(Math.max(...drop), session.session).toBeGreaterThanOrEqual(3);
    }
  });

  it("should name each pose once and take each session from a recorded run", () => {
    const names = fixture.poses.map((pose) => pose.name);
    const recorded = fixture.source.sessions.map((session) => session.session);

    expect(new Set(names).size).toBe(names.length);
    expect(new Set(recorded).size).toBe(recorded.length);
    for (const pose of fixture.poses) {
      for (const session of pose.sessions) {
        expect(recorded, pose.name).toContain(session.session);
      }
    }
  });
});

describe.each(fixture.poses)("the captured pose $name", (pose) => {
  it("should hold at least 12 counted frames in every session", () => {
    for (const session of pose.sessions) {
      expect(session.frames, session.session).toBeGreaterThanOrEqual(
        MIN_FRAMES_PER_SESSION,
      );
    }
  });

  it("should have kept its game clock within 2 % of the wall clock", () => {
    for (const session of pose.sessions) {
      expect(session.gameRate, session.session).toBeGreaterThanOrEqual(0.98);
      expect(session.gameRate, session.session).toBeLessThanOrEqual(1.02);
    }
  });

  it("should record a largest frame delta within Oolite's tick clamp", () => {
    for (const session of pose.sessions) {
      expect(session.maxFrameGameSeconds, session.session).toBeGreaterThan(0);
      expect(session.maxFrameGameSeconds, session.session).toBeLessThanOrEqual(
        MAX_FRAME_GAME_SECONDS,
      );
    }
  });

  it("should give every counted frame its game time, from 0 upward", () => {
    for (const session of pose.sessions) {
      expect(session.frameGameSeconds, session.session).toHaveLength(
        session.frames,
      );
      expect(session.frameGameSeconds[0], session.session).toBe(0);
      session.frameGameSeconds.forEach((seconds, index) => {
        const before = session.frameGameSeconds[index - 1];
        if (before !== undefined) expect(seconds).toBeGreaterThan(before);
      });
      expect(session.frameGameSeconds.at(-1)).toBeLessThan(60);
    }
  });

  it("should place the eye at its eye distance from the sun", () => {
    const distance = Math.hypot(
      pose.pose.eye[0] - pose.pose.sun[0],
      pose.pose.eye[1] - pose.pose.sun[1],
      pose.pose.eye[2] - pose.pose.sun[2],
    );

    expect(distance / pose.sunRadius / pose.eyeRadii).toBeCloseTo(1, 6);
  });

  it("should carry every session's statistics in every bin, combined by frame count", () => {
    const frames = pose.sessions.map((session) => session.frames);
    const total = frames.reduce((sum, n) => sum + n, 0);

    for (const bin of pose.bins) {
      expect(bin.sessions.map((session) => session.n)).toEqual(frames);
      for (const channel of [0, 1, 2] as const) {
        const mean =
          bin.sessions.reduce(
            (sum, session) => sum + session.n * session.mean[channel],
            0,
          ) / total;
        expect(bin.mean[channel]).toBeCloseTo(mean, 5);
      }
    }
  });

  it("should list each counted cell once, inside a kept bin", () => {
    const bins = new Map(pose.bins.map((bin) => [bin.bin, bin.sectors]));
    const perBin = new Map<number, number>();
    const seen = new Set<string>();
    for (const [bin, sector] of pose.cells) {
      seen.add(`${String(bin)}:${String(sector)}`);
      perBin.set(bin, (perBin.get(bin) ?? 0) + 1);
    }

    expect(seen.size).toBe(pose.cells.length);
    expect(perBin).toEqual(bins);
  });

  it("should take its background from the bins beyond ring 4 plus 1 degree", () => {
    // E5, written out again: the median of the bin means whose bin starts at or beyond the cut.
    const beyond = pose.bins.filter(
      (bin) =>
        bin.bin * SUN_CLOSE_RULE.ANGLE_BIN_DEGREES >= pose.backgroundCutDegrees,
    );

    expect(pose.backgroundBins).toBe(beyond.length);
    if (pose.background === null) {
      expect(beyond).toHaveLength(0);
      return;
    }
    for (const channel of [0, 1, 2] as const) {
      const means = beyond
        .map((bin) => bin.mean[channel])
        .sort((a, b) => a - b);
      const lower = means[(means.length - 1) >> 1] ?? NaN;
      const upper = means[means.length >> 1] ?? NaN;
      expect(pose.background[channel]).toBeCloseTo((lower + upper) / 2, 5);
    }
  });

  it("should show the disc edge within 2 px of Oolite's analytic ring-0 angle", () => {
    if (pose.discEdge === null) return;
    // atan(R d / (d^2 - R^2)) with d in sun radii (OOSunEntity.m:243, the billboard's ring 0).
    const analytic =
      Math.atan2(pose.eyeRadii, pose.eyeRadii * pose.eyeRadii - 1) / DEGREE;

    expect(pose.discEdge.analyticDegrees).toBeCloseTo(analytic, 5);
    expect(pose.discEdge.toleranceDegrees).toBeLessThanOrEqual(
      MAX_EDGE_TOLERANCE_DEGREES,
    );
    expect(
      Math.abs(pose.discEdge.measuredDegrees - analytic),
    ).toBeLessThanOrEqual(pose.discEdge.toleranceDegrees);
  });
});

describe("the tracer pose lave-3R-axis", () => {
  it("should be in the fixture with its disc edge on screen", () => {
    const pose = fixture.poses.find((entry) => entry.name === "lave-3R-axis");

    expect(pose?.system).toBe("Lave");
    expect(pose?.eyeRadii).toBe(3);
    expect(pose?.discEdge).not.toBeNull();
  });
});
