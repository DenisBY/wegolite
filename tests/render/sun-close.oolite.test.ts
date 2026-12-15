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
 * analytic ring-0 angle atan(R d / (d^2 - R^2)). Three Wegolite predictions
 * are read here: rule T1's, ring 0 of `writeCoronaArrays` (plan 28-02), rule
 * T4's, the star glare of `createSun` (plan 28-04), and the band replay of
 * rules T2, T3, T5 and T7, the shimmering corona cast against every captured
 * band profile (plan 28-05, `predictBandProfile` in tests/helpers).
 *
 * A failure here is a contradiction between the fixture and its own rule; it
 * is answered by a new capture or a model-consensus rule change, never by a
 * wider tolerance.
 *
 * The rule the fixture's `rule` block pins (`SUN_CLOSE_RULE` in reading.ts
 * holds it with E1 to E8; plans 28-02, 28-04 and 28-05 apply it):
 *
 * - T1, disc edge: |theta_W - theta_O| is at most the pose's tolerance angle,
 *   the angle `EDGE_TOLERANCE_PX` subtend along the radius at the edge.
 * - T2, band: Wegolite's prediction runs E8, E3 and E4 by casting the E8
 *   rays against the band and fan triangles in the per-frame precomputed
 *   form (each triangle's ray-independent terms computed once per frame; the
 *   plain per-ray form is a rule change), with `MIN_SEEDS`
 *   ensemble members (hashed member seeds, each simulated session with its
 *   own hue offset, warm-up and the session's frames at their recorded game
 *   times, in ticks of at most `REPLAY_TICK_SECONDS`). A sample's HDR is
 *   `backgroundHdr(B)` + (1 - alpha_star) x k x band: exactly 0 for a channel
 *   whose B is at most `BLACK_BACKGROUND_MAX_LEVEL`, the tone map's inverse of
 *   B less the dither mean above it. One scale k per system is fitted in
 *   displayed levels over `K_SEARCH` by `fitScale` on the pass-1 interpolant
 *   through `K_NODES`; it must lie in `K_PER_SYSTEM`, and the pooled k in
 *   `K_POOLED`. At the fitted k, from the exact second pass, each bin-channel
 *   from the disc edge plus `EDGE_EXCLUSION_DEGREES` to ring 4 plus
 *   `BACKGROUND_MARGIN_DEGREES` has the bound `bandBinBound`:
 *   max(`BAND_FLOOR_LEVELS` + `MEDIAN_QUANTISATION_LEVELS`,
 *   sqrt(`BAND_SIGMA`^2 (SE_O^2 + s_W^2) + (`BAND_POSITION_PX` x slope)^2)).
 *   Per system at most max(1, floor(`BAND_EXCEEDANCE_FRACTION` x n)) of the n
 *   tests may exceed their bound, none by more than
 *   `BAND_EXCEEDANCE_MAX_FACTOR` times it, and every pose's pooled RMS is at
 *   most `BAND_RMS_LIMIT_LEVELS`. A bin with no counted neighbour has no
 *   slope and leaves T2. One shimmer variant's replay takes at most
 *   `REPLAY_BUDGET_SECONDS` alone on the remote test machine and at most
 *   `REPLAY_BUDGET_LOADED_SECONDS` within the remote full test run; both are
 *   recorded readings under Vitest without coverage, as the second stage of
 *   `npm test` runs it, never asserted in a test, and an overrun stops for
 *   model consensus.
 * - T3, behind the eye (`oresri-1p5R-side80`): T2 over every bin to the
 *   window edge, and no confirmed artefact.
 * - T4, star glare: per channel |M_O - L_W| is at most
 *   `GLARE_TOLERANCE_LEVELS` + `MEDIAN_QUANTISATION_LEVELS`, L_W the level of
 *   `backgroundHdr(B)` x (1 - alpha) + disc x alpha plus the dither mean, B
 *   the window median of `lave-away-200`.
 * - T5, saturation in two stages: while fitting, a bin-channel leaves when
 *   M_O is at or above `SATURATED_MIN_LEVEL`; with the fitted k it leaves the
 *   bound test, the exceedance count, the RMS and T7 when M_O or M_W is.
 * - T6: a failed T1 to T4 or T7 is a contradiction between Wegolite and
 *   Oolite, reported with its numbers; no tolerance is widened.
 * - T7, shimmer amplitude: per pose and channel Q = sqrt(sum sd_W^2 /
 *   sum sd_O^2) over the T2 bins, both spreads pooled within sessions. The
 *   pose-channels of `amplitudeGate` (S_O at least `AMPLITUDE_MIN_LEVELS`
 *   before pinning) fail when Q lies outside [1 / `AMPLITUDE_RATIO_LIMIT`,
 *   `AMPLITUDE_RATIO_LIMIT`]; a listed one whose run-time S_O fell below
 *   `AMPLITUDE_MIN_LEVELS`, and any other, fails when S_W is at least twice
 *   `AMPLITUDE_MIN_LEVELS`. A shimmer that never wraps is reported only.
 */

import { readFileSync } from "node:fs";

import fc from "fast-check";
import * as THREE from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";

import { SystemSchema } from "../../src/content/schemas/system.js";
import { starGlareAlpha } from "../../src/render/bodies/star-glare.js";
import {
  createSun,
  sunDiscColour,
  sunOuterCoronaColour,
} from "../../src/render/bodies/sun.js";
import {
  CORONA_SAMPLES,
  coronaIndex,
  coronaRanrotSeed,
  createCoronaArrays,
  createCoronaShimmer,
  writeCoronaArrays,
} from "../../src/render/bodies/sun-corona.js";
import type {
  CoronaArrays,
  CoronaShimmerVariant,
} from "../../src/render/bodies/sun-corona.js";
import type { Rgb } from "../../src/render/lighting.js";
import {
  DITHER_MEAN_LEVELS,
  ooliteLevelOfHdr,
} from "../../src/render/oolite-output.js";
import { createRanrot } from "../../src/sim/economy/ranrot.js";
import {
  amplitudeVerdict,
  backgroundHdr,
  bandBinBound,
  directionAtAngles,
  e8DroppedBins,
  ensembleMemberSeed,
  fitScale,
  kNodeWeights,
  meanRingRadii,
  medianOf,
  poseCoverage,
  ringAngleDegrees,
  starGlareCheck,
  SUN_CLOSE_RULE,
  windowPointOfDirection,
  type CapturedPose,
} from "../../tools/oolite-reference/sun-close/reading.js";
import {
  PARALLEL_DETERMINANT,
  TRIANGLES_PER_SECTOR,
  advanceShimmer,
  cellMedianLevels,
  coronaRingAngleDegrees,
  coronaTriangleTerms,
  createCoronaRayHits,
  createCoronaTriangleTerms,
  predictBandProfile,
  replayRays,
  sectorTriangle,
  startReplaySession,
  traceCoronaRay,
} from "../helpers/sun-close.js";
import type {
  BandPrediction,
  BillboardRay,
  CoronaRayHits,
  ReplayPose,
} from "../helpers/sun-close.js";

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

/**
 * Every constant of the rule (plan 28-01 Task 3 step 3), by name.
 */
const RULE_CONSTANT_NAMES = [
  "ANGLE_BIN_DEGREES",
  "AZIMUTH_SECTORS",
  "MIN_PIXELS_PER_CELL",
  "MIN_SECTORS",
  "MASK_MARGIN_DEGREES",
  "STATION_MASK_DEGREES",
  "MIN_FRAMES_PER_SESSION",
  "MIN_SESSIONS",
  "HOLD_SECONDS",
  "RHO1_CAP",
  "EDGE_TOLERANCE_PX",
  "MIN_EDGE_SECTORS",
  "WEGOLITE_RADIAL_SAMPLES",
  "WEGOLITE_AZIMUTH_STEP_DEGREES",
  "MIN_SEEDS",
  "MEMBER_SEED_HASH",
  "WARMUP_WRAPS",
  "REPLAY_TICK_SECONDS",
  "K_NODES",
  "K_SEARCH",
  "K_SCAN_STEP",
  "K_FIT_TOLERANCE",
  "K_PER_SYSTEM",
  "K_POOLED",
  "EDGE_EXCLUSION_DEGREES",
  "BAND_SIGMA",
  "BAND_FLOOR_LEVELS",
  "MEDIAN_QUANTISATION_LEVELS",
  "BLACK_BACKGROUND_MAX_LEVEL",
  "BAND_POSITION_PX",
  "BAND_EXCEEDANCE_FRACTION",
  "BAND_EXCEEDANCE_MAX_FACTOR",
  "BAND_RMS_LIMIT_LEVELS",
  "REPLAY_BUDGET_SECONDS",
  "REPLAY_BUDGET_LOADED_SECONDS",
  "GLARE_TOLERANCE_LEVELS",
  "SATURATED_MIN_LEVEL",
  "AMPLITUDE_RATIO_LIMIT",
  "AMPLITUDE_MIN_LEVELS",
  "ARTEFACT_STEP_LEVELS",
  "ARTEFACT_SIGMA",
  "RING_GUARD_DEGREES",
] as const;

/**
 * The estimator's own numbers that the rule object pins as well: E1's window
 * and field of view, E5's margin and E6's windows.
 */
const ESTIMATOR_CONSTANT_NAMES = [
  "FOV_VALUE_DEGREES",
  "WINDOW_WIDTH_PX",
  "WINDOW_HEIGHT_PX",
  "BACKGROUND_MARGIN_DEGREES",
  "EDGE_DISC_WINDOW_DEGREES",
  "EDGE_OUTSIDE_WINDOW_DEGREES",
  "EDGE_SEARCH_DEGREES",
  "EDGE_SAMPLE_STEP_DEGREES",
] as const;

/** T3's pose: its T2 bins run to the window edge. */
const BEHIND_THE_EYE_POSE = "oresri-1p5R-side80";

const CHANNEL_NAMES = ["r", "g", "b"] as const;

/**
 * The replay's time limits detect a hang, they do not hold the budget (rule
 * T2): each is at least 5 times the hook's or case's reading in the remote
 * full test run and at least `REPLAY_BUDGET_SECONDS`.
 */
const REPLAY_HOOK_TIMEOUT_MS =
  5 * SUN_CLOSE_RULE.REPLAY_BUDGET_LOADED_SECONDS * 1000;
const REPLAY_CASE_TIMEOUT_MS = 5 * SUN_CLOSE_RULE.REPLAY_BUDGET_SECONDS * 1000;

/** The time limit of the case that casts every ray in both trace forms. */
const TRACE_FORM_TIMEOUT_MS = 120_000;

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
    e8DroppedBinCount: Count,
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
    rule: z
      .object(
        Object.fromEntries(
          [...RULE_CONSTANT_NAMES, ...ESTIMATOR_CONSTANT_NAMES].map((name) => [
            name,
            z.union([Finite, z.string().min(1), z.array(Finite).min(2)]),
          ]),
        ),
      )
      .strict(),
    poses: z.array(Pose).min(1),
    amplitudeGate: z.array(
      z
        .object({
          pose: z.string().min(1),
          channel: z.enum(["r", "g", "b"]),
          sOolite: Finite.min(1),
          bins: Count.min(1),
        })
        .strict(),
    ),
    artefactAudit: z.array(
      z
        .object({
          pose: z.string().min(1),
          candidates: z.array(
            z
              .object({
                kind: z.enum(["radial", "azimuthal"]),
                bin: Count,
                sector: Count.max(23),
                channel: z.enum(["r", "g", "b"]),
                secondDifference: Finite,
                threshold: Finite.positive(),
              })
              .strict(),
          ),
          verdict: z.enum(["none", "artefact"]),
          note: z.string().min(1),
        })
        .strict(),
    ),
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

  it("should hold exactly the rule's named constants", () => {
    expect(new Set(Object.keys(SUN_CLOSE_RULE))).toEqual(
      new Set([...RULE_CONSTANT_NAMES, ...ESTIMATOR_CONSTANT_NAMES]),
    );
  });

  it("SUN_CLOSE_RULE holds the budget consensus values", () => {
    // The budget consensus of 2026-12-15, read from the imported rule, never from the fixture's copy.
    expect(SUN_CLOSE_RULE.WEGOLITE_RADIAL_SAMPLES).toBe(2);
    expect(SUN_CLOSE_RULE.WEGOLITE_AZIMUTH_STEP_DEGREES).toBe(1.5);
    expect(SUN_CLOSE_RULE.MIN_SEEDS).toBe(16);
    expect(SUN_CLOSE_RULE.REPLAY_BUDGET_SECONDS).toBe(100);
    expect(SUN_CLOSE_RULE.REPLAY_BUDGET_LOADED_SECONDS).toBe(180);
  });

  it("should search the scale between the first and the last node", () => {
    expect(SUN_CLOSE_RULE.K_SEARCH).toEqual([
      SUN_CLOSE_RULE.K_NODES[0],
      SUN_CLOSE_RULE.K_NODES.at(-1),
    ]);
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

  it("should take B and SE_B from the bins beyond ring 4 plus 1 degree, or from its -bg pose", () => {
    // E5, written out again: per channel the median of the bin means M whose bin starts at or
    // beyond the cut, and the SE of the bin at that median (the larger of the two middle bins').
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
      expect(windowOf(pose.backgroundSource).se).toEqual(pose.backgroundSe);
      return;
    }
    for (const channel of [0, 1, 2] as const) {
      const sorted = beyond
        .map((bin) => ({ mean: bin.mean[channel], se: bin.se[channel] }))
        .sort((a, b) => a.mean - b.mean || a.se - b.se);
      const lower = sorted[(sorted.length - 1) >> 1];
      const upper = sorted[sorted.length >> 1];
      if (lower === undefined || upper === undefined) {
        throw new Error(`${pose.name} has no bin beyond the cut`);
      }
      expect(pose.background[channel]).toBeCloseTo(
        (lower.mean + upper.mean) / 2,
        5,
      );
      expect(pose.backgroundSe[channel]).toBe(Math.max(lower.se, upper.se));
    }
  });

  it("should count the bins E8 drops as the fixture records", () => {
    expect(gateBinsOf(pose).dropped).toHaveLength(pose.e8DroppedBinCount);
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

/**
 * Rule T1: ring 0 of Wegolite's ported arrays against Oolite's measured disc
 * edge. The capture against the analytic angle is plan 28-01's self-check
 * above. Ring 0 carries no noise, so the noise values given here do not matter.
 * T1 pins the port's arrays and the compiled system data to the captured edge;
 * rings 1 to 4 meet the captures in plan 28-05 (T2). A failure is a
 * contradiction (T6), never answered by a wider tolerance.
 */
describe("rule T1, the disc edge of the ported arrays", () => {
  const edgePoses = bandPoses.flatMap((pose) =>
    pose.discEdge === null ? [] : [{ ...pose, discEdge: pose.discEdge }],
  );

  it("should replay every band pose but the behind-the-eye one, which shows no edge", () => {
    expect(edgePoses.map((pose) => pose.name)).toEqual(
      bandPoses
        .map((pose) => pose.name)
        .filter((name) => name !== BEHIND_THE_EYE_POSE),
    );
  });

  it.each(edgePoses)(
    "$name should see ring 0 within 2 px of Oolite's measured edge",
    (pose) => {
      const system = systemOf(pose);
      expect(pose.coronaFlare).toBe(system.corona_flare);
      expect(pose.coronaHues).toBe(system.corona_hues);
      expect(system.sunRadius / pose.sunRadius).toBeCloseTo(1, 6);
      const distance = pose.eyeRadii * system.sunRadius;
      const arrays = createCoronaArrays();

      writeCoronaArrays(
        {
          sunRadius: system.sunRadius,
          coronaFlare: system.corona_flare,
          discColour: sunDiscColour(system.sun_color),
          outerCoronaColour: sunOuterCoronaColour(system.sun_color),
          blending: system.corona_hues,
          rvalue: new Float32Array(CORONA_SAMPLES).fill(0.5),
          stage: 0,
        },
        distance,
        arrays,
      );

      const angle = coronaRingAngleDegrees(arrays.position, 0, distance);
      expect(
        Math.abs(angle - pose.discEdge.measuredDegrees),
      ).toBeLessThanOrEqual(pose.discEdge.toleranceDegrees);
    },
  );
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

describe("the amplitude gate", () => {
  it("should list exactly the pose-channels whose Oolite spread is at least 1 level", () => {
    // T7's list, recomputed from the fixture's own cells, POSE vectors and per-session sd_s.
    const recomputed = bandPoses.flatMap((pose) =>
      (["r", "g", "b"] as const).flatMap((channel, c) => {
        const spread = ooliteSpreadOf(pose, c as 0 | 1 | 2);
        return spread !== null &&
          spread.sOolite >= SUN_CLOSE_RULE.AMPLITUDE_MIN_LEVELS
          ? [{ pose: pose.name, channel, ...spread }]
          : [];
      }),
    );

    expect(
      fixture.amplitudeGate.map(({ pose, channel, bins }) => ({
        pose,
        channel,
        bins,
      })),
    ).toEqual(
      recomputed.map(({ pose, channel, bins }) => ({ pose, channel, bins })),
    );
    fixture.amplitudeGate.forEach((entry, index) => {
      expect(entry.sOolite).toBeCloseTo(recomputed[index]?.sOolite ?? NaN, 5);
    });
  });

  it("should gate at least one pose-channel", () => {
    expect(fixture.amplitudeGate.length).toBeGreaterThan(0);
  });
});

describe("the artefact audit", () => {
  it("should hold one verdict per band pose", () => {
    expect(fixture.artefactAudit.map((entry) => entry.pose)).toEqual(
      bandPoses.map((pose) => pose.name),
    );
  });
});

describe("the backgrounds and Oolite's star glare", () => {
  /** The poses whose star glare the rule reads: every band pose and the glare background. */
  const glarePoses = fixture.poses.filter(
    (pose) => pose.kind === "band" || pose.name === "lave-away-200",
  );

  it.each(glarePoses)(
    "$name should carry no star glare its background could lose",
    (pose) => {
      expect(glareAt(pose).verdict).not.toBe("stop");
    },
  );

  it.each(fixture.poses)(
    "$name should keep every background channel clear of the black branch's edge at B = 1",
    (pose) => {
      // The verdict is taken at the eye where B is captured: a glare pose's B is lave-away-200's.
      const captured =
        pose.backgroundSource === "bins" || pose.backgroundSource === "window"
          ? pose
          : pose.kind === "glare"
            ? poseNamed(pose.backgroundSource)
            : pose;
      const lit = glareAt(captured).verdict === "lit";

      for (const channel of [0, 1, 2] as const) {
        const b = pose.background[channel];
        const margin = 3 * pose.backgroundSe[channel];
        if (lit) expect(Math.abs(b - 1)).toBeGreaterThan(margin);
        else expect(b > 1 && b <= 1 + margin).toBe(false);
      }
    },
  );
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

/**
 * Rule T4: the level of the star glare Wegolite draws, the colour and alpha
 * read from the built overlay's uniforms, against Oolite's captured window. A
 * failure is a contradiction (T6), never answered by a wider tolerance.
 */
describe("rule T4, the star glare of the built overlay", () => {
  const background = windowOf("lave-away-200").mean;
  const tolerance =
    SUN_CLOSE_RULE.GLARE_TOLERANCE_LEVELS +
    SUN_CLOSE_RULE.MEDIAN_QUANTISATION_LEVELS;

  it.each([
    "lave-glare-110",
    "lave-glare-120",
    "lave-glare-130",
    "lave-glare-140",
  ])("%s should show the captured level on every channel", (name) => {
    const { visible, colour, alpha } = drawnStarGlare(poseNamed(name));

    expect(visible).toBe(true);
    const level = starGlareLevel(background, alpha, colour);
    for (const channel of [0, 1, 2] as const) {
      expect(
        Math.abs(level[channel] - windowOf(name).mean[channel]),
      ).toBeLessThanOrEqual(tolerance);
    }
  });

  it("should draw nothing at lave-away-200 and predict its captured level", () => {
    const { visible, colour, alpha } = drawnStarGlare(
      poseNamed("lave-away-200"),
    );

    expect(visible).toBe(false);
    expect(alpha).toBe(0);
    const level = starGlareLevel(background, alpha, colour);
    for (const channel of [0, 1, 2] as const) {
      expect(
        Math.abs(level[channel] - background[channel]),
      ).toBeLessThanOrEqual(tolerance);
    }
  });

  it.each([
    { b: 0.49, level: 0.5 },
    { b: 0.5, level: 0.5 },
    { b: 0.51, level: 0.5 },
    { b: 1, level: 0.5 },
    { b: 7.25, level: 7.25 },
    { b: 31, level: 31 },
  ])(
    "should read a grey background of $b as level $level without a glare",
    ({ b, level }) => {
      const predicted = starGlareLevel([b, b, b], 0, [80, 80, 80]);

      for (const channel of predicted) {
        expect(Math.abs(channel - level)).toBeLessThanOrEqual(1e-6);
      }
    },
  );

  it("should predict one level under lave-glare-130's glare for every black background", () => {
    const { colour, alpha } = drawnStarGlare(poseNamed("lave-glare-130"));
    const black = starGlareLevel([0.5, 0.5, 0.5], alpha, colour);

    for (const b of [0.45, 0.55, 1]) {
      const predicted = starGlareLevel([b, b, b], alpha, colour);
      for (const channel of [0, 1, 2] as const) {
        expect(
          Math.abs(predicted[channel] - black[channel]),
          String(b),
        ).toBeLessThanOrEqual(1e-9);
      }
    }
  });
});

// The band replay (rules E8, T2, T3, T5 and T7, plan 28-05)

describe("traceCoronaRay", () => {
  it(
    "precomputed trace form equals the plain Moller-Trumbore form",
    () => {
      const terms = createCoronaTriangleTerms();
      const arrays = createCoronaArrays();
      const precomputed = createCoronaRayHits();
      const plain = createCoronaRayHits();
      let cast = 0;
      let disc = 0;
      let bands = 0;
      let otherTriangles = 0;
      let largestDifference = 0;

      for (const pose of bandPoses) {
        const replay = replayPoseOf(pose);
        const { cameraDistance, bins } = replayRays(replay, SUN_CLOSE_RULE);
        const times = pose.sessions[0]?.frameGameSeconds ?? [];
        const session = startReplaySession(
          systemOf(pose),
          pose.sunRadius,
          createRanrot(ensembleMemberSeed(1)),
          SUN_CLOSE_RULE,
        );
        for (const index of [0, times.length >> 1, times.length - 1]) {
          session.advanceTo(times[index] ?? NaN);
          writeCoronaArrays(session.input, cameraDistance, arrays);
          coronaTriangleTerms(arrays, cameraDistance, terms);
          for (const ray of bins.flatMap((bin) => bin.cells.flat())) {
            traceCoronaRay(terms, ray, precomputed);
            plainTraceCoronaRay(arrays, cameraDistance, ray, plain);
            cast += 1;
            const hit = plain.triangles.subarray(0, plain.count);
            if (hit.some((triangle) => triangle < 360)) disc += 1;
            if (hit.some((triangle) => triangle >= 360)) bands += 1;
            if (
              precomputed.count !== plain.count ||
              hit.some((triangle, i) => triangle !== precomputed.triangles[i])
            ) {
              otherTriangles += 1;
            }
            largestDifference = Math.max(
              largestDifference,
              Math.abs(precomputed.red - plain.red),
              Math.abs(precomputed.green - plain.green),
              Math.abs(precomputed.blue - plain.blue),
            );
          }
        }
      }

      console.log(
        `trace-form rays=${String(cast)} disc=${String(disc)} bands=${String(bands)} largestDifference=${largestDifference.toExponential(2)}`,
      );
      expect(bandPoses.map((pose) => pose.name)).toContain(BEHIND_THE_EYE_POSE);
      expect(disc).toBeGreaterThan(1_000);
      expect(bands).toBeGreaterThan(1_000);
      expect(otherTriangles).toBe(0);
      expect(largestDifference).toBeLessThanOrEqual(1e-12);
    },
    TRACE_FORM_TIMEOUT_MS,
  );
});

describe("cellMedianLevels", () => {
  function medianLevels(
    rays: readonly Rgb[],
    hdrB: Rgb,
    glareAlpha: number,
    k: number,
  ): number[] {
    const out = new Float64Array(3);
    cellMedianLevels(Float64Array.from(rays.flat()), hdrB, glareAlpha, k, out);
    return [...out];
  }

  it("should take the median after the tone map, which mixes the channels", () => {
    // Three rays whose red levels are 146.11, 147.69 and 147.27: the ray with
    // the middle red colour is not the one with the middle red level.
    const [red] = medianLevels(
      [
        [0.39, 0.4, 0.4],
        [0.4, 0.4, 0.4],
        [0.408, 0.3, 0.4],
      ],
      [0, 0, 0],
      0,
      1,
    );

    expect(Math.abs((red ?? NaN) - 147.27)).toBeLessThanOrEqual(0.01);
  });

  it("should equal the per-channel median of each ray's dithered, capped level", () => {
    const channel = fc.double({ min: 0, max: 2, noNaN: true });
    const [low, high] = SUN_CLOSE_RULE.K_SEARCH;
    fc.assert(
      fc.property(
        fc.array(fc.tuple(channel, channel, channel), {
          minLength: 1,
          maxLength: 60,
          size: "max",
        }),
        fc.tuple(channel, channel, channel),
        fc.double({ min: 0, max: 0.005, noNaN: true }),
        fc.double({ min: low, max: high, noNaN: true }),
        (rays, hdrB, glareAlpha, k) => {
          const shown = rays.map((ray) => {
            const at = (c: 0 | 1 | 2): number =>
              hdrB[c] + (1 - glareAlpha) * k * ray[c];
            return ooliteLevelOfHdr([at(0), at(1), at(2)]).map((level) =>
              Math.min(255, level + DITHER_MEAN_LEVELS),
            );
          });

          const levels = medianLevels(rays, hdrB, glareAlpha, k);

          for (const c of [0, 1, 2] as const) {
            const expected = medianOf(shown.map((level) => level[c] ?? NaN));
            expect(Math.abs((levels[c] ?? NaN) - expected)).toBeLessThanOrEqual(
              1e-9,
            );
          }
        },
      ),
      { seed: 2805, numRuns: 300 },
    );
  });
});

describe("advanceShimmer", () => {
  const lave = systemById("g0-s7");

  /** Lave's shimmer, counting the values its wraps draw. */
  function countedShimmer() {
    const refreshes = createRanrot(1);
    let drawn = 0;
    const shimmer = createCoronaShimmer({
      random: createRanrot(coronaRanrotSeed(lave.random_seed)),
      refreshRandom: {
        randf() {
          drawn += 1;
          return refreshes.randf();
        },
      },
      coronaShimmer: lave.corona_shimmer,
      coronaHues: lave.corona_hues,
    });
    return { shimmer, wraps: () => drawn / 360 };
  }

  it("should move a fresh shimmer by its speed times the whole time, whatever the gaps", () => {
    const { shimmer, wraps } = countedShimmer();
    const clock = { seconds: 0 };
    const gaps = Array.from({ length: 40 }, (_, i) => 0.31 + 0.083 * (i % 11));

    for (const gap of gaps) advanceShimmer(shimmer, clock, gap, SUN_CLOSE_RULE);

    const total = gaps.reduce((sum, gap) => sum + gap, 0);
    const stages = shimmer.speed * total;
    expect(clock.seconds).toBeCloseTo(total, 9);
    expect(stages).toBeGreaterThan(2);
    expect(stages % 1).toBeGreaterThan(0.01);
    expect(Math.abs(shimmer.stage - (stages % 1))).toBeLessThanOrEqual(1e-9);
    expect(wraps()).toBe(Math.floor(stages));
  });

  it("should cross a gap longer than one tick in full", () => {
    const { shimmer, wraps } = countedShimmer();

    advanceShimmer(shimmer, { seconds: 5 }, 2, SUN_CLOSE_RULE);

    expect(SUN_CLOSE_RULE.REPLAY_TICK_SECONDS).toBeLessThan(2);
    expect(wraps() + shimmer.stage).toBeCloseTo(shimmer.speed * 2, 9);
  });
});

describe("predictBandProfile", () => {
  it.each([
    { b: 16, level: 16 },
    { b: 0.49, level: 0.5 },
    { b: 0.5, level: 0.5 },
    { b: 0.51, level: 0.5 },
    { b: 1, level: 0.5 },
  ])(
    "should predict level $level beyond the corona over a grey background of $b",
    ({ b, level }) => {
      const pose = bandPoses.find(({ name }) => name === "lave-3R-axis");
      if (pose === undefined) throw new Error("no pose lave-3R-axis");
      const beyond = pose.cells.filter(
        ([bin]) =>
          bin * SUN_CLOSE_RULE.ANGLE_BIN_DEGREES >= pose.backgroundCutDegrees,
      );
      const [first] = beyond;
      if (first === undefined) throw new Error("no cell beyond the corona");
      const cells = beyond.filter(([bin]) => bin === first[0]).slice(0, 2);
      expect(cells).toHaveLength(2);

      const predicted = predictBandProfile(
        { ...replayPoseOf(pose), cells, background: [b, b, b] },
        systemOf(pose),
        SUN_CLOSE_RULE,
        1,
      );

      expect(predicted.bins).toEqual([first[0]]);
      expect(predicted.means).toHaveLength(3);
      for (const mean of predicted.means) {
        expect(Math.abs(mean - level)).toBeLessThanOrEqual(1e-6);
      }
    },
  );
});

const REPLAYED_SYSTEMS = ["Lave", "Oresri", "Isence"] as const;
type ReplayedSystem = (typeof REPLAYED_SYSTEMS)[number];

/**
 * One system's replay, run once in its block's `beforeAll`: rule E8's first
 * pass over every band pose, the scale fit on its node means, then the exact
 * second pass at the fitted scale. The T2 bins of each pose are fixed from
 * Oolite's data before the fit, so one set feeds the fit, the bounds, the
 * exceedances, the RMS and T7.
 */
interface SystemReplay {
  readonly k: number;
  readonly poses: readonly PoseReplay[];
  /** The largest |interpolated - exact| bin value at the fitted scale: a record only. */
  readonly interpolationError: number;
}

interface PoseReplay extends FitInput {
  readonly exact: BandPrediction;
}

/** What the scale fit reads of a pose. */
interface FitInput {
  readonly pose: FixtureBandPose;
  readonly bins: ReturnType<typeof gateBinsOf>["bins"];
  readonly nodes: BandPrediction;
}

/** Each shimmer variant's replays, under keys of their own. */
const replays = new Map<string, SystemReplay>();

function replayKey(
  variant: CoronaShimmerVariant,
  system: ReplayedSystem,
): string {
  return `${variant}:${system}`;
}

function replayOf(
  variant: CoronaShimmerVariant,
  system: ReplayedSystem,
): SystemReplay {
  const replay = replays.get(replayKey(variant, system));
  if (replay === undefined) {
    throw new Error(`the ${variant} replay of ${system} has not run`);
  }
  return replay;
}

function poseReplayOf(
  variant: CoronaShimmerVariant,
  system: ReplayedSystem,
  name: string,
): PoseReplay {
  const replay = replayOf(variant, system).poses.find(
    ({ pose }) => pose.name === name,
  );
  if (replay === undefined) throw new Error(`no replay of ${name}`);
  return replay;
}

describe.each(REPLAYED_SYSTEMS)(
  "rules T2, T3 and T7, the band replay of %s",
  (system) => {
    const poses = bandPoses.filter((pose) => pose.system === system);
    const listed = fixture.amplitudeGate.filter((entry) =>
      poses.some((pose) => pose.name === entry.pose),
    );

    beforeAll(() => {
      runReplay("oolite", system, poses);
    }, REPLAY_HOOK_TIMEOUT_MS);

    it("should give its members spread draws, not a progression", () => {
      // Read from the hook's result: this case traces nothing and is never
      // skipped, because Vitest skips the hook of a block with no case to run.
      expectSpreadDraws("oolite", system, 0);
    });

    it(
      "should fit one scale k within K_PER_SYSTEM",
      () => {
        expectSystemScale("oolite", system);
      },
      REPLAY_CASE_TIMEOUT_MS,
    );

    it.each(poses)(
      "$name should show Oolite's band profile within its bounds",
      ({ name }) => {
        expectBandProfile("oolite", system, name);
      },
      REPLAY_CASE_TIMEOUT_MS,
    );

    it(
      "should exceed its bounds in no more than the allowed few of its tests",
      () => {
        expectFewExceedances("oolite", system);
      },
      REPLAY_CASE_TIMEOUT_MS,
    );

    it.each(listed)(
      "should read the $bins bins the amplitude gate lists for $pose $channel",
      (entry) => {
        const { bins, exact } = poseReplayOf("oolite", system, entry.pose);
        const c = CHANNEL_NAMES.indexOf(entry.channel) as 0 | 1 | 2;
        const read = bins.filter(
          (bin) =>
            exact.bins.includes(bin.bin) &&
            bin.mean[c] < SUN_CLOSE_RULE.SATURATED_MIN_LEVEL,
        );
        expect(read).toHaveLength(entry.bins);
      },
      REPLAY_CASE_TIMEOUT_MS,
    );

    it.each(poses)(
      "$name should shimmer as strongly as Oolite's corona does",
      ({ name }) => {
        const replay = poseReplayOf("oolite", system, name);
        for (const c of [0, 1, 2] as const) {
          const { verdict } = loggedAmplitude("oolite", replay, c);
          expect(verdict, `channel ${CHANNEL_NAMES[c]}`).not.toBe("fail");
        }
      },
      REPLAY_CASE_TIMEOUT_MS,
    );
  },
);

describe("rules T2 and T7 over the three systems", () => {
  it(
    "should fit one scale k to every system's bins within K_POOLED",
    () => {
      expectPooledScale("oolite");
    },
    REPLAY_CASE_TIMEOUT_MS,
  );

  it(
    "should still gate the amplitude of at least one listed pose-channel",
    () => {
      // None left would be a contradiction to report (T6), not a pass.
      const kept = REPLAYED_SYSTEMS.flatMap(
        (system) => replayOf("oolite", system).poses,
      ).flatMap((replay) =>
        ([0, 1, 2] as const)
          .map((c) => amplitudeOf(replay, c))
          .filter(({ gated, bins }) => gated && bins > 0),
      );

      console.log(
        `replay-gate oolite kept=${String(kept.length)} of ${String(fixture.amplitudeGate.length)}`,
      );
      expect(kept.length).toBeGreaterThan(0);
    },
    REPLAY_CASE_TIMEOUT_MS,
  );
});

describe.each(REPLAYED_SYSTEMS)(
  "candidate shimmer (temporary, D-03): rules T2, T3 and T7, the band replay of %s",
  (system) => {
    const poses = bandPoses.filter((pose) => pose.system === system);

    beforeAll(() => {
      runReplay("candidate", system, poses);
    }, REPLAY_HOOK_TIMEOUT_MS);

    it.each([1, 2])(
      "should give its members spread draws in session %i, not a progression",
      (session) => {
        // Never skipped, as the baseline's case. The candidate draws no
        // refreshes, so session 2 reads the member's draws 4 to 6.
        expectSpreadDraws("candidate", system, session - 1);
      },
    );

    it(
      "should fit one scale k within K_PER_SYSTEM",
      () => {
        expectSystemScale("candidate", system);
      },
      REPLAY_CASE_TIMEOUT_MS,
    );

    it.each(poses)(
      "$name should show Oolite's band profile within its bounds",
      ({ name }) => {
        expectBandProfile("candidate", system, name);
      },
      REPLAY_CASE_TIMEOUT_MS,
    );

    it(
      "should exceed its bounds in no more than the allowed few of its tests",
      () => {
        expectFewExceedances("candidate", system);
      },
      REPLAY_CASE_TIMEOUT_MS,
    );

    it(
      "candidate T7 verdicts are report-only",
      () => {
        // D-03 lets the candidate change how the band moves and varies, which
        // T7 measures: rule T7 reports it and gates nothing.
        for (const replay of replayOf("candidate", system).poses) {
          for (const c of [0, 1, 2] as const) {
            const { verdict } = loggedAmplitude("candidate", replay, c);
            expect(["reported", "no-bins"]).toContain(verdict);
          }
        }
      },
      REPLAY_CASE_TIMEOUT_MS,
    );
  },
);

describe("candidate shimmer (temporary, D-03): pooled fit", () => {
  it(
    "should fit one scale k to every system's bins within K_POOLED",
    () => {
      expectPooledScale("candidate");
    },
    REPLAY_CASE_TIMEOUT_MS,
  );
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

/** The eye's distance from the sun's centre in metres, from the pose's POSE vectors. */
function eyeDistanceOf(pose: FixturePose): number {
  return Math.hypot(
    pose.pose.eye[0] - pose.pose.sun[0],
    pose.pose.eye[1] - pose.pose.sun[1],
    pose.pose.eye[2] - pose.pose.sun[2],
  );
}

/** What Wegolite's sun body draws as its star glare at the pose's eye distance. */
function drawnStarGlare(pose: FixturePose) {
  const system = systemOf(pose);
  const sun = createSun(system, pose.sunRadius, system.sun_color);
  sun.setStarGlare(
    starGlareAlpha({
      cameraDistance: eyeDistanceOf(pose),
      sunRadius: pose.sunRadius,
      coronaFlare: sun.coronaFlare,
    }),
  );
  const { material, visible } = sun.starGlare;
  if (!(material instanceof THREE.ShaderMaterial)) {
    throw new Error("the star glare is not drawn by one ShaderMaterial");
  }
  const colour = z
    .instanceof(THREE.Vector3)
    .parse(material.uniforms["uColour"]?.value);
  const alpha = Finite.parse(material.uniforms["uAlpha"]?.value);
  sun.dispose();
  return { visible, alpha, colour: [colour.x, colour.y, colour.z] as Rgb };
}

/** T4's level model: the glare blended over the background's HDR, displayed and dithered. */
function starGlareLevel(background: Rgb, alpha: number, colour: Rgb): Rgb {
  const hdr = backgroundHdr(background, SUN_CLOSE_RULE);
  const blended = (channel: 0 | 1 | 2) =>
    hdr[channel] * (1 - alpha) + colour[channel] * alpha;
  const level = ooliteLevelOfHdr([blended(0), blended(1), blended(2)]);
  return [
    level[0] + DITHER_MEAN_LEVELS,
    level[1] + DITHER_MEAN_LEVELS,
    level[2] + DITHER_MEAN_LEVELS,
  ];
}

/** Oolite's star glare at the pose's own eye distance, from its POSE vectors. */
function glareAt(pose: FixturePose) {
  return starGlareCheck({
    eyeRadii: eyeDistanceOf(pose) / pose.sunRadius,
    coronaFlare: pose.coronaFlare,
    discColour: sunDiscColour(systemOf(pose).sun_color),
  });
}

/**
 * A band pose's T2 bins before T5 (T3's bins, to the window edge, for the
 * behind-the-eye pose): from the analytic disc edge plus
 * `EDGE_EXCLUSION_DEGREES` to ring 4 plus the background margin, less the
 * bins E8 drops and the bins left with no counted neighbour.
 */
function gateBinsOf(pose: FixtureBandPose) {
  const rings = meanRingRadii(pose).map((radius) =>
    ringAngleDegrees(pose.eyeRadii, radius),
  );
  const from = (rings[0] ?? NaN) + SUN_CLOSE_RULE.EDGE_EXCLUSION_DEGREES;
  const to =
    pose.name === BEHIND_THE_EYE_POSE
      ? Infinity
      : (rings[4] ?? NaN) + SUN_CLOSE_RULE.BACKGROUND_MARGIN_DEGREES;
  const dropped = e8DroppedBins(capturedPoseOf(pose), pose.cells);
  const predicted = new Set(
    pose.bins.map((bin) => bin.bin).filter((bin) => !dropped.includes(bin)),
  );
  const bins = pose.bins.filter((bin) => {
    const edge = bin.bin * SUN_CLOSE_RULE.ANGLE_BIN_DEGREES;
    return (
      edge >= from &&
      edge < to &&
      predicted.has(bin.bin) &&
      (predicted.has(bin.bin - 1) || predicted.has(bin.bin + 1))
    );
  });
  return { bins, dropped };
}

/**
 * T7's Oolite spread of one pose-channel: S_O = sqrt(mean sd_O^2) over the
 * gate bins below `SATURATED_MIN_LEVEL` (T5's first stage), sd_O^2 a bin's
 * per-session variances pooled with (n_s - 1) weights. Null with no bin.
 */
function ooliteSpreadOf(pose: FixtureBandPose, channel: 0 | 1 | 2) {
  const bins = gateBinsOf(pose).bins.filter(
    (bin) => bin.mean[channel] < SUN_CLOSE_RULE.SATURATED_MIN_LEVEL,
  );
  if (bins.length === 0) return null;
  const variances = bins.map(
    (bin) =>
      bin.sessions.reduce(
        (sum, session) => sum + (session.n - 1) * session.sd[channel] ** 2,
        0,
      ) / bin.sessions.reduce((sum, session) => sum + session.n - 1, 0),
  );
  const mean = variances.reduce((sum, value) => sum + value, 0) / bins.length;
  return { sOolite: Math.sqrt(mean), bins: bins.length };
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

/** The fixture's band pose as the replay takes it. */
function replayPoseOf(pose: FixtureBandPose): ReplayPose {
  return {
    captured: capturedPoseOf(pose),
    cells: pose.cells,
    sunRadius: pose.sunRadius,
    background: pose.background,
    sessions: pose.sessions,
  };
}

/** Replay a system's band poses: the node pass, the scale fit, the exact pass. */
function replaySystem(
  variant: CoronaShimmerVariant,
  poses: readonly FixtureBandPose[],
): SystemReplay {
  const fitted = poses.map((pose): FitInput => ({
    pose,
    bins: gateBinsOf(pose).bins,
    nodes: predictBandProfile(
      replayPoseOf(pose),
      systemOf(pose),
      SUN_CLOSE_RULE,
      undefined,
      variant,
    ),
  }));
  const k = fitScale(fitObjective(fitted), SUN_CLOSE_RULE);
  const replayed = fitted.map((input): PoseReplay => ({
    ...input,
    exact: predictBandProfile(
      replayPoseOf(input.pose),
      systemOf(input.pose),
      SUN_CLOSE_RULE,
      k,
      variant,
    ),
  }));
  return {
    k,
    poses: replayed,
    interpolationError: Math.max(
      ...replayed.map(({ nodes, exact }) => {
        const interpolated = interpolatedMeans(nodes, k);
        return exact.means.reduce(
          (largest, mean, i) =>
            Math.max(largest, Math.abs(mean - (interpolated[i] ?? NaN))),
          0,
        );
      }),
    ),
  };
}

/** Run and keep one system's replay, and log its time: the bulk of rule T2's budget. */
function runReplay(
  variant: CoronaShimmerVariant,
  system: ReplayedSystem,
  poses: readonly FixtureBandPose[],
): void {
  const start = performance.now();
  replays.set(replayKey(variant, system), replaySystem(variant, poses));
  const seconds = (performance.now() - start) / 1000;
  console.log(`replay-hook ${variant} ${system} ${seconds.toFixed(2)}`);
}

// The checks of rules T2, T3 and T7, the same for every shimmer variant.

/** The members' draws in one session, as the system's hook stored them: spread out, no progression. */
function expectSpreadDraws(
  variant: CoronaShimmerVariant,
  system: ReplayedSystem,
  session: number,
): void {
  const first = replayOf(variant, system).poses[0];
  const draws = first?.exact.memberDraws.map((sessions) => sessions[session]);
  const us = draws?.map((draw) => draw?.u ?? NaN) ?? [];
  const offsets = draws?.map((draw) => draw?.hueOffsetDegrees ?? NaN) ?? [];

  expect(us).toHaveLength(SUN_CLOSE_RULE.MIN_SEEDS);
  expect(Math.max(...us) - Math.min(...us)).toBeGreaterThan(0.8);
  expect(
    offsets.reduce((sum, offset) => sum + offset, 0) / offsets.length,
  ).toBeGreaterThan(0.5);
  const bends = us
    .slice(2)
    .map((u, i) => u - 2 * (us[i + 1] ?? NaN) + (us[i] ?? NaN));
  const straight = bends.filter(
    (bend) => Math.abs(bend - Math.round(bend)) < 0.01,
  );
  expect(straight.length).toBeLessThan(bends.length / 2);
}

function expectSystemScale(
  variant: CoronaShimmerVariant,
  system: ReplayedSystem,
): void {
  const { k, interpolationError } = replayOf(variant, system);
  console.log(
    `replay-fit ${variant} ${system} k=${k.toFixed(4)} interpolationError=${interpolationError.toExponential(2)}`,
  );
  expect(k).toBeGreaterThanOrEqual(SUN_CLOSE_RULE.K_PER_SYSTEM[0]);
  expect(k).toBeLessThanOrEqual(SUN_CLOSE_RULE.K_PER_SYSTEM[1]);
}

function expectBandProfile(
  variant: CoronaShimmerVariant,
  system: ReplayedSystem,
  name: string,
): void {
  const replay = poseReplayOf(variant, system, name);
  const tests = bandTestsOf(replay);
  const rms = Math.sqrt(
    tests.reduce((sum, test) => sum + test.residual ** 2, 0) / tests.length,
  );
  const worst = Math.max(
    ...tests.map((test) => Math.abs(test.residual) / test.bound),
  );
  console.log(
    `replay-pose ${variant} ${name} bins=${String(replay.bins.length)} tests=${String(tests.length)} saturatedFit=${String(saturatedCounts(replay).fit)} saturatedTest=${String(saturatedCounts(replay).test)} dropped=${String(replay.exact.droppedBins.length)} emptyCells=${String(replay.exact.emptyCells)} exceeding=${String(tests.filter(isExceeded).length)} worstRatio=${worst.toFixed(3)} rms=${rms.toFixed(3)}`,
  );

  expect(replay.exact.droppedBins).toHaveLength(replay.pose.e8DroppedBinCount);
  expect(tests.length).toBeGreaterThan(0);
  expect(
    tests.filter(
      (test) =>
        Math.abs(test.residual) >
        SUN_CLOSE_RULE.BAND_EXCEEDANCE_MAX_FACTOR * test.bound,
    ),
  ).toEqual([]);
  expect(rms).toBeLessThanOrEqual(SUN_CLOSE_RULE.BAND_RMS_LIMIT_LEVELS);
}

function expectFewExceedances(
  variant: CoronaShimmerVariant,
  system: ReplayedSystem,
): void {
  const tests = replayOf(variant, system).poses.flatMap(bandTestsOf);
  const exceeding = tests.filter(isExceeded);
  const allowed = Math.max(
    1,
    Math.floor(SUN_CLOSE_RULE.BAND_EXCEEDANCE_FRACTION * tests.length),
  );
  console.log(
    `replay-exceedances ${variant} ${system} tests=${String(tests.length)} exceeding=${String(exceeding.length)} allowed=${String(allowed)}`,
  );
  expect(exceeding.length, JSON.stringify(exceeding)).toBeLessThanOrEqual(
    allowed,
  );
}

function expectPooledScale(variant: CoronaShimmerVariant): void {
  const poses = REPLAYED_SYSTEMS.flatMap(
    (system) => replayOf(variant, system).poses,
  );
  expect(poses.map(({ pose }) => pose.name).sort()).toEqual(
    bandPoses.map((pose) => pose.name).sort(),
  );

  const k = fitScale(fitObjective(poses), SUN_CLOSE_RULE);

  console.log(`replay-fit ${variant} pooled k=${k.toFixed(4)}`);
  expect(k).toBeGreaterThanOrEqual(SUN_CLOSE_RULE.K_POOLED[0]);
  expect(k).toBeLessThanOrEqual(SUN_CLOSE_RULE.K_POOLED[1]);
}

/** T7 for one pose and channel, with its numbers logged. */
function loggedAmplitude(
  variant: CoronaShimmerVariant,
  replay: PoseReplay,
  c: 0 | 1 | 2,
) {
  const amplitude = amplitudeOf(replay, c, variant);
  const { gated, verdict, q, sOolite, sWegolite, bins } = amplitude;
  console.log(
    `replay-amplitude ${variant} ${replay.pose.name} ${CHANNEL_NAMES[c]} gated=${String(gated)} verdict=${verdict} bins=${String(bins)} Q=${q?.toFixed(3) ?? "none"} sOolite=${sOolite?.toFixed(3) ?? "none"} sWegolite=${sWegolite?.toFixed(3) ?? "none"}`,
  );
  return amplitude;
}

/** The node means' interpolant at a scale: per bin, then channel. */
function interpolatedMeans(nodes: BandPrediction, k: number): Float64Array {
  const weights = kNodeWeights(k, nodes.scales);
  return Float64Array.from({ length: nodes.bins.length * 3 }, (_, i) => {
    const bin = Math.floor(i / 3);
    return weights.reduce(
      (sum, weight, node) =>
        sum +
        weight *
          (nodes.means[(bin * weights.length + node) * 3 + (i % 3)] ?? NaN),
      0,
    );
  });
}

/**
 * T2's objective: the squared difference in displayed levels over the poses' T2
 * bins and channels, without those saturated in Oolite (T5, first stage).
 */
function fitObjective(poses: readonly FitInput[]): (k: number) => number {
  const inputs = poses.map(({ bins, nodes }) => ({
    nodes,
    targets: bins.flatMap((bin) => {
      const at = nodes.bins.indexOf(bin.bin);
      return ([0, 1, 2] as const)
        .filter((c) => bin.mean[c] < SUN_CLOSE_RULE.SATURATED_MIN_LEVEL)
        .map((c) => ({ index: at * 3 + c, level: bin.mean[c] }));
    }),
  }));
  return (k) =>
    inputs.reduce((total, { nodes, targets }) => {
      const means = interpolatedMeans(nodes, k);
      return targets.reduce(
        (sum, { index, level }) => sum + (level - (means[index] ?? NaN)) ** 2,
        total,
      );
    }, 0);
}

/** One bin and channel of rule T2, at the fitted scale. */
interface BandTest {
  readonly pose: string;
  readonly bin: number;
  readonly channel: "r" | "g" | "b";
  /** Oolite's level less Wegolite's. */
  readonly residual: number;
  readonly bound: number;
}

function isExceeded(test: BandTest): boolean {
  return Math.abs(test.residual) > test.bound;
}

/** The exact second pass at one bin and channel. */
function exactAt(exact: BandPrediction, bin: number, c: 0 | 1 | 2) {
  const at = exact.bins.indexOf(bin);
  if (at < 0) return null;
  return {
    mean: exact.means[at * 3 + c] ?? NaN,
    memberSd: exact.memberSd[at * 3 + c] ?? NaN,
    withinSd: exact.withinSd[at * 3 + c] ?? NaN,
  };
}

/**
 * A pose's T2 bins of one channel after both stages of T5: without the bins
 * saturated in Oolite or in the prediction.
 */
function unsaturatedBins({ bins, exact }: PoseReplay, c: 0 | 1 | 2) {
  return bins.flatMap((bin) => {
    const predicted = exactAt(exact, bin.bin, c);
    if (predicted === null) {
      throw new Error(`the replay has no bin ${String(bin.bin)}`);
    }
    return bin.mean[c] < SUN_CLOSE_RULE.SATURATED_MIN_LEVEL &&
      predicted.mean < SUN_CLOSE_RULE.SATURATED_MIN_LEVEL
      ? [{ bin, predicted }]
      : [];
  });
}

/** How many of a pose's bin-channels each stage of T5 takes out. */
function saturatedCounts(replay: PoseReplay): { fit: number; test: number } {
  const all = replay.bins.length * 3;
  const below = replay.bins.reduce(
    (sum, bin) =>
      sum +
      bin.mean.filter((level) => level < SUN_CLOSE_RULE.SATURATED_MIN_LEVEL)
        .length,
    0,
  );
  const kept = ([0, 1, 2] as const).reduce<number>(
    (sum, c) => sum + unsaturatedBins(replay, c).length,
    0,
  );
  return { fit: all - below, test: all - kept };
}

/** T2's tests of a pose: every unsaturated bin and channel against `bandBinBound`. */
function bandTestsOf(replay: PoseReplay): BandTest[] {
  const { pose, exact } = replay;
  return ([0, 1, 2] as const).flatMap((c) =>
    unsaturatedBins(replay, c).map(({ bin, predicted }): BandTest => {
      // The central difference where both neighbours are predicted, else the
      // one-sided one; a bin with neither is not among the T2 bins.
      const before = exactAt(exact, bin.bin - 1, c);
      const after = exactAt(exact, bin.bin + 1, c);
      const span = (before === null ? 0 : 1) + (after === null ? 0 : 1);
      const rise = (after ?? predicted).mean - (before ?? predicted).mean;
      return {
        pose: pose.name,
        bin: bin.bin,
        channel: CHANNEL_NAMES[c],
        residual: bin.mean[c] - predicted.mean,
        bound: bandBinBound(
          {
            seOolite: bin.se[c],
            sdWegolite: predicted.memberSd,
            slopeLevelsPerDegree:
              rise / (span * SUN_CLOSE_RULE.ANGLE_BIN_DEGREES),
            pixelAngleDegrees: pixelAngleOf(pose, bin.bin),
          },
          SUN_CLOSE_RULE,
        ),
      };
    }),
  );
}

/**
 * The angle one pixel subtends along the radius at a bin, the smallest over the
 * bin's counted sectors as E6 takes a pose's edge tolerance, each read on the
 * sector's centre line across the bin.
 */
function pixelAngleOf(pose: FixtureBandPose, bin: number): number {
  const captured = capturedPoseOf(pose);
  const width = SUN_CLOSE_RULE.ANGLE_BIN_DEGREES;
  const angles = pose.cells
    .filter((cell) => cell[0] === bin)
    .flatMap(([, sector]) => {
      const phi = ((sector + 0.5) * 360) / SUN_CLOSE_RULE.AZIMUTH_SECTORS;
      const [inner, outer] = [bin, bin + 1].map((edge) =>
        windowPointOfDirection(
          captured,
          directionAtAngles(captured, edge * width, phi),
        ),
      );
      if (inner == null || outer == null) return [];
      return [width / Math.hypot(outer[0] - inner[0], outer[1] - inner[1])];
    });
  if (angles.length === 0) {
    throw new Error(`bin ${String(bin)} of ${pose.name} is off the window`);
  }
  return Math.min(...angles);
}

/** T7 for one pose and channel of a replay. */
function amplitudeOf(
  replay: PoseReplay,
  c: 0 | 1 | 2,
  variant: CoronaShimmerVariant = "oolite",
) {
  const bins = unsaturatedBins(replay, c);
  const gated = fixture.amplitudeGate.some(
    (entry) =>
      entry.pose === replay.pose.name && entry.channel === CHANNEL_NAMES[c],
  );
  return {
    gated,
    bins: bins.length,
    ...amplitudeVerdict(
      {
        sdOolite: bins.map(({ bin }) => ooliteSdOf(bin, c)),
        sdWegolite: bins.map(({ predicted }) => predicted.withinSd),
        gated,
        // Oolite's shimmer wraps, so its spread is tested within
        // `AMPLITUDE_RATIO_LIMIT` of Oolite's own; one that never wraps is
        // reported only (T7).
        reportOnly: variant === "candidate",
      },
      SUN_CLOSE_RULE,
    ),
  };
}

/** sd_O of one bin and channel: the sessions' standard deviations pooled with (n_s - 1) weights. */
function ooliteSdOf(
  bin: FixtureBandPose["bins"][number],
  c: 0 | 1 | 2,
): number {
  const squares = bin.sessions.reduce(
    (sum, session) => sum + (session.n - 1) * session.sd[c] ** 2,
    0,
  );
  const freedom = bin.sessions.reduce((sum, session) => sum + session.n - 1, 0);
  return Math.sqrt(squares / freedom);
}

/**
 * The plain Moller-Trumbore test of one ray, every term computed for the ray:
 * what `traceCoronaRay` must equal. It is kept in this file alone, so that the
 * replay cannot fall back to it.
 */
function plainTraceCoronaRay(
  arrays: CoronaArrays,
  cameraDistance: number,
  ray: BillboardRay,
  out: CoronaRayHits,
): void {
  const index = coronaIndex();
  const eye = new THREE.Vector3(0, 0, -cameraDistance);
  const direction = new THREE.Vector3(ray.x, ray.y, ray.z);
  const corner = (vertex: number): THREE.Vector3 =>
    new THREE.Vector3().fromArray(arrays.position, vertex * 3);
  Object.assign(out, { red: 0, green: 0, blue: 0, count: 0 });

  const sectors =
    ray.sectorBelow < 0 ? [ray.sector] : [ray.sector, ray.sectorBelow];
  for (const sector of sectors) {
    if (out.count > 0) return;
    for (let slot = 0; slot < TRIANGLES_PER_SECTOR; slot += 1) {
      const triangle = sectorTriangle(sector, slot);
      const vertices = [0, 1, 2].map((i) => index[triangle * 3 + i] ?? NaN);
      const [a = NaN, b = NaN, c = NaN] = vertices;
      const origin = corner(a);
      const edge1 = corner(b).sub(origin);
      const edge2 = corner(c).sub(origin);
      const p = direction.clone().cross(edge2);
      const determinant = edge1.dot(p);
      if (Math.abs(determinant) < PARALLEL_DETERMINANT) continue;
      const toEye = eye.clone().sub(origin);
      const u = toEye.dot(p) / determinant;
      const q = toEye.cross(edge1);
      const v = direction.dot(q) / determinant;
      const distance = edge2.dot(q) / determinant;
      if (u < 0 || v < 0 || u + v > 1 || !(distance > 0)) continue;

      out.triangles[out.count] = triangle;
      out.count += 1;
      const colour = (channel: number): number =>
        (1 - u - v) * (arrays.colour[a * 3 + channel] ?? NaN) +
        u * (arrays.colour[b * 3 + channel] ?? NaN) +
        v * (arrays.colour[c * 3 + channel] ?? NaN);
      // The disc is opaque and of one colour; a band adds colour x alpha.
      const strength =
        triangle < 360
          ? 1
          : (1 - u - v) * (arrays.alpha[a] ?? NaN) +
            u * (arrays.alpha[b] ?? NaN) +
            v * (arrays.alpha[c] ?? NaN);
      out.red += colour(0) * strength;
      out.green += colour(1) * strength;
      out.blue += colour(2) * strength;
    }
  }
}
