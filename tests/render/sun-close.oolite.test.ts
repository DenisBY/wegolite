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
 * their shot times, and for a band pose the counted cells and bins, the disc
 * edge and the background, for a glare or background pose the window median.
 * This file checks the fixture's shape and the reader against Oolite alone:
 * each measured disc edge lies within its 2 px tolerance angle of Oolite's
 * analytic ring-0 angle atan(R d / (d^2 - R^2)). No Wegolite prediction is
 * read here.
 *
 * A failure here is a contradiction between the fixture and its own rule; it
 * is answered by a new capture or a model-consensus rule change, never by a
 * wider tolerance.
 */

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";
import { z } from "zod";

import { SystemSchema } from "../../src/content/schemas/system.js";
import { sunDiscColour } from "../../src/render/bodies/sun.js";
import {
  meanRingRadii,
  poseCoverage,
  ringAngleDegrees,
  starGlareCheck,
  SUN_CLOSE_RULE,
  type CapturedPose,
} from "../../tools/oolite-reference/sun-close/reading.js";

const DEGREE = Math.PI / 180;

/**
 * The pose table of plan 28-01: Lave's eight band poses, its four star-glare
 * poses and their background, Oresri's three band poses and Isence's two.
 */
const EXPECTED_POSE_NAMES = [
  "lave-2R-off25a",
  "lave-2R-off25b",
  "lave-3R-axis",
  "lave-3R-off20a",
  "lave-3R-off25b",
  "lave-4R-axis",
  "lave-4R-off20a",
  "lave-4R-off25b",
  "lave-glare-110",
  "lave-glare-120",
  "lave-glare-130",
  "lave-glare-140",
  "lave-away-200",
  "oresri-1p5R-side80",
  "oresri-2p1R-off40a",
  "oresri-3R-off20a",
  "isence-2R-off25a",
  "isence-3R-off20a",
] as const;

/** The five poses that share one eye ray and one view: T4's glare poses and their background. */
const GLARE_SET = [
  "lave-glare-110",
  "lave-glare-120",
  "lave-glare-130",
  "lave-glare-140",
  "lave-away-200",
] as const;

const Finite = z.number().refine(Number.isFinite, "not a finite number");
const Count = z.number().int().nonnegative();
const Vector = z.tuple([Finite, Finite, Finite]);
const Level = Finite.min(0).max(255);
const Spread = Finite.nonnegative();
const Correlation = Finite.min(0).max(0.9);
const Levels = z.tuple([Level, Level, Level]);
const Spreads = z.tuple([Spread, Spread, Spread]);
const Correlations = z.tuple([Correlation, Correlation, Correlation]);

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

/** One session's E4 statistics of a quantity, per channel. */
const SessionStatistics = z
  .object({ n: Count, mean: Levels, sd: Spreads, rho1: Correlations })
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
    sessions: z.array(SessionStatistics).min(1),
  })
  .strict();

const poseFields = {
  name: z.string().regex(/^[A-Za-z0-9_-]+$/),
  system: z.enum(["Lave", "Oresri", "Isence"]),
  eyeRadii: Finite.gt(1),
  offAxisDegrees: Finite.min(0).max(180),
  displacementAzimuthDegrees: Finite.min(0).max(360),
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
  backgroundCutDegrees: Finite,
  background: Levels,
  backgroundSe: Spreads,
  backgroundSource: z.string().min(1),
};

const BandPose = z
  .object({
    ...poseFields,
    kind: z.literal("band"),
    cells: z.array(Cell).min(1),
    bins: z.array(Bin).min(1),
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
    backgroundBins: Count,
  })
  .strict();

/** A glare or background pose: E7's window median per channel. */
const WindowPose = z
  .object({
    ...poseFields,
    kind: z.enum(["glare", "background"]),
    window: z
      .object({
        pixels: Count.min(1),
        mean: Levels,
        se: Spreads,
        sessions: z.array(SessionStatistics).min(1),
      })
      .strict(),
  })
  .strict();

const Pose = z.discriminatedUnion("kind", [BandPose, WindowPose]);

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
                system: z.enum(["Lave", "Oresri", "Isence"]),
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

type FixturePose = z.infer<typeof Pose>;
type FixtureBandPose = z.infer<typeof BandPose>;

const fixture = SunCloseFixture.parse(
  JSON.parse(
    readFileSync(
      new URL("../fixtures/oolite-reference/sun-close.json", import.meta.url),
      "utf8",
    ),
  ),
);

const galaxy0 = z
  .array(SystemSchema)
  .parse(
    JSON.parse(
      readFileSync(
        new URL("../../src/content/generated/systems/g0.json", import.meta.url),
        "utf8",
      ),
    ),
  );

const bandPoses = fixture.poses.filter(
  (pose): pose is FixtureBandPose => pose.kind === "band",
);
const windowPoses = fixture.poses.filter((pose) => pose.kind !== "band");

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

  it("should hold exactly the poses of the table", () => {
    const names = fixture.poses.map((pose) => pose.name);

    expect(names).toHaveLength(new Set(names).size);
    expect(new Set(names)).toEqual(new Set(EXPECTED_POSE_NAMES));
  });

  it("should hold two sessions of each system, each from its own run", () => {
    const sessions = fixture.source.sessions;

    expect(sessions.map((session) => session.session).sort()).toEqual([
      "isence-1",
      "isence-2",
      "lave-1",
      "lave-2",
      "oresri-1",
      "oresri-2",
    ]);
    expect(new Set(sessions.map((session) => session.runDirectory)).size).toBe(
      6,
    );
  });

  it("should show bloom going off in every session: at least 3 levels on some channel", () => {
    for (const session of fixture.source.sessions) {
      const drop = session.bloomCheck.on.map(
        (level, channel) => level - (session.bloomCheck.off[channel] ?? NaN),
      );
      expect(Math.max(...drop), session.session).toBeGreaterThanOrEqual(3);
    }
  });

  it("should have logged the sun colour of each system's compiled record", () => {
    for (const session of fixture.source.sessions) {
      expect(session.sunColor, session.session).toEqual(
        systemById(session.systemId).sun_color,
      );
    }
  });
});

describe.each(fixture.poses)("the captured pose $name", (pose) => {
  it("should hold two sessions of its system with at least 12 counted frames each", () => {
    const system = pose.system.toLowerCase();

    expect(pose.sessions.map((session) => session.session)).toEqual([
      `${system}-1`,
      `${system}-2`,
    ]);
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

  it("should carry the corona of its system's compiled record", () => {
    const system = systemOf(pose);

    expect(pose.coronaFlare).toBe(system.corona_flare);
    expect(pose.coronaHues).toBe(system.corona_hues);
    expect(pose.coronaShimmer).toBe(system.corona_shimmer);
  });
});

describe.each(bandPoses)("the band pose $name", (pose) => {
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

  it("should hold a bin of at least 2 counted sectors in every band", () => {
    // The analytic mean ring angles; a band holds the bins whose lower edge lies in it (E2).
    const rings = meanRingRadii(pose).map((radius) =>
      ringAngleDegrees(pose.eyeRadii, radius),
    );

    for (const band of [0, 1, 2, 3] as const) {
      const inBand = pose.bins.filter((bin) => {
        const edge = bin.bin * SUN_CLOSE_RULE.ANGLE_BIN_DEGREES;
        return edge >= (rings[band] ?? NaN) && edge < (rings[band + 1] ?? NaN);
      });
      expect(inBand.length, `band ${String(band)}`).toBeGreaterThanOrEqual(1);
    }
  });

  it("should still find 2 sectors in every band and in the background with the masks of its POSE line", () => {
    const coverage = poseCoverage({
      pose: capturedPoseOf(pose),
      coronaFlare: pose.coronaFlare,
      coronaHues: pose.coronaHues,
    });

    coverage.bands.forEach((band, ring) => {
      expect(band.sectors, `band ${String(ring)}`).toBeGreaterThanOrEqual(2);
    });
    if (pose.backgroundSource === "bins") {
      expect(coverage.background.sectors).toBeGreaterThanOrEqual(2);
    }
  });

  it("should take its background from the bins beyond ring 4 plus 1 degree, or from its -bg pose", () => {
    // E5, written out again: the median of the bin means whose bin starts at or beyond the cut.
    const cut =
      ringAngleDegrees(pose.eyeRadii, meanRingRadii(pose)[4]) +
      SUN_CLOSE_RULE.BACKGROUND_MARGIN_DEGREES;
    const beyond = pose.bins.filter(
      (bin) => bin.bin * SUN_CLOSE_RULE.ANGLE_BIN_DEGREES >= cut,
    );

    expect(pose.backgroundCutDegrees).toBeCloseTo(cut, 5);
    expect(pose.backgroundBins).toBe(beyond.length);
    if (pose.backgroundSource !== "bins") {
      expect(beyond).toHaveLength(0);
      expect(pose.backgroundSource).toBe(`${pose.name}-bg`);
      expect(windowOf(pose.backgroundSource).mean).toEqual(pose.background);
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

  it("should lie outside Oolite's star glare or carry a glare its background can read", () => {
    const glare = starGlareCheck({
      eyeRadii: pose.eyeRadii,
      coronaFlare: pose.coronaFlare,
      discColour: sunDiscColour(systemOf(pose).sun_color),
    });

    expect(["none", "lit"]).toContain(glare.verdict);
  });
});

describe.each(windowPoses)("the $kind pose $name", (pose) => {
  it("should hold the window median and its standard error per channel and session", () => {
    const window = windowOf(pose.name);

    expect(window.sessions.map((session) => session.n)).toEqual(
      pose.sessions.map((session) => session.frames),
    );
    expect(window.pixels).toBeLessThanOrEqual(1280 * 720);
  });

  it("should hold no band in its window: every pixel lies beyond ring 4 plus 1 degree", () => {
    const coverage = poseCoverage({
      pose: capturedPoseOf(pose),
      coronaFlare: pose.coronaFlare,
      coronaHues: pose.coronaHues,
    });

    for (const band of coverage.bands) expect(band.bins).toHaveLength(0);
  });
});

describe("the star-glare poses and their background", () => {
  const poses = GLARE_SET.map((name) => poseNamed(name));
  const reference = poses[0];

  it.each(poses)(
    "$name should share the eye ray, forward and up of the set",
    (pose) => {
      if (reference === undefined) throw new Error("the glare set is empty");
      const ray = eyeRay(pose);
      const expected = eyeRay(reference);

      for (const axis of [0, 1, 2] as const) {
        expect(Math.abs(ray[axis] - expected[axis])).toBeLessThanOrEqual(1e-6);
        expect(
          Math.abs(pose.pose.forward[axis] - reference.pose.forward[axis]),
        ).toBeLessThanOrEqual(1e-6);
        expect(
          Math.abs(pose.pose.up[axis] - reference.pose.up[axis]),
        ).toBeLessThanOrEqual(1e-6);
      }
    },
  );

  it("should look 150 degrees away from the sun", () => {
    for (const pose of poses) {
      const ray = eyeRay(pose);
      const cosine =
        -ray[0] * pose.pose.forward[0] -
        ray[1] * pose.pose.forward[1] -
        ray[2] * pose.pose.forward[2];
      expect(Math.acos(cosine) / DEGREE, pose.name).toBeCloseTo(150, 3);
    }
  });

  it("should take every glare pose's background from lave-away-200", () => {
    const away = windowOf("lave-away-200");

    for (const pose of poses) {
      expect(pose.background, pose.name).toEqual(away.mean);
      expect(pose.backgroundSe, pose.name).toEqual(away.se);
      expect(pose.backgroundSource).toBe(
        pose.name === "lave-away-200" ? "window" : "lave-away-200",
      );
    }
  });
});

// Helpers

function systemById(id: string) {
  const system = galaxy0.find((candidate) => candidate.id === id);
  if (system === undefined) throw new Error(`no system ${id} in galaxy 0`);
  return system;
}

function systemOf(pose: FixturePose) {
  const session = fixture.source.sessions.find(
    (candidate) => candidate.system === pose.system,
  );
  if (session === undefined) throw new Error(`no session of ${pose.system}`);
  return systemById(session.systemId);
}

function poseNamed(name: string): FixturePose {
  const pose = fixture.poses.find((candidate) => candidate.name === name);
  if (pose === undefined) throw new Error(`no pose ${name} in the fixture`);
  return pose;
}

function windowOf(name: string) {
  const pose = poseNamed(name);
  if (pose.kind === "band") throw new Error(`${name} is a band pose`);
  return pose.window;
}

/** The unit vector from the sun's centre to the eye. */
function eyeRay(pose: FixturePose): readonly [number, number, number] {
  const offset = [
    pose.pose.eye[0] - pose.pose.sun[0],
    pose.pose.eye[1] - pose.pose.sun[1],
    pose.pose.eye[2] - pose.pose.sun[2],
  ] as const;
  const size = Math.hypot(...offset);
  return [offset[0] / size, offset[1] / size, offset[2] / size];
}

/** The fixture's pose as the reader takes a parsed POSE line. */
function capturedPoseOf(pose: FixturePose): CapturedPose {
  return {
    ...pose.pose,
    serial: 1,
    name: pose.name,
    eyeRadii: pose.eyeRadii,
    holdSeconds: fixture.source.holdSeconds,
    clock: 0,
    frames: 0,
  };
}
