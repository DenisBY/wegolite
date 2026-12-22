// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The reader of the close-range sun captures (Phase 28 plan 01, D-09).
 *
 * The same code reads Oolite's captured shots and, in the later plans,
 * Wegolite's predictions, so the comparison rule lives here once. This file is
 * pure: no file, process or clock access. Every function takes the pose as
 * the probe logged it (the `POSE` line's Oolite world vectors).
 *
 * Estimator (E8, the tolerances T1 to T7 and the artefact audit A1 to A3 are
 * in `SUN_CLOSE_RULE`'s comment; README "Close-range sun measurement (Phase
 * 28)" has the rule in prose):
 *
 * - E1 projection: window 1280 x 720, focal length 640 / tan(57.2 / 2 deg),
 *   principal point the window's centre, pixel centres at +0.5. The eye is
 *   the `POSE` line's `eye=`. theta is the angle between a pixel's ray and
 *   the sun-centre ray, phi the azimuth about the sun-centre ray from the
 *   projection of the camera up vector (90 degrees is toward the camera's
 *   right when the sun is on the axis). A pixel within the planet's angular
 *   radius plus `MASK_MARGIN_DEGREES` of the planet-centre ray, or within
 *   `STATION_MASK_DEGREES` of the station-centre ray, is dropped.
 * - E2 cells: bins of `ANGLE_BIN_DEGREES` in theta and `AZIMUTH_SECTORS`
 *   sectors in phi; a cell's frame value is the per-channel median of its
 *   pixels, and a cell counts when it holds `MIN_PIXELS_PER_CELL` pixels.
 * - E3 bins: per frame the mean over a bin's counted sectors; a bin with
 *   fewer than `MIN_SECTORS` counted sectors is dropped for the pose, and its
 *   cells with it (the cell list holds the counted cells of the kept bins).
 * - E4 statistics: per session the mean, the sample standard deviation, the
 *   lag-1 autocorrelation (capped at `RHO1_CAP`, 0 when negative) and the
 *   standard error it widens; sessions combine by frame count.
 * - E5 background: the median of the bin means beyond the analytic ring-4
 *   angle plus `BACKGROUND_MARGIN_DEGREES`.
 * - E6 disc edge: per sector, along its centre line, the first crossing of
 *   the midpoint between the disc level and the outside level near Oolite's
 *   analytic ring-0 angle atan(R d / (d^2 - R^2)).
 * - E7 glare: the window's per-channel median beyond ring 4.
 *
 * `poseCoverage` checks, before and after a capture, that a pose's window
 * holds every band and a background; `starGlareCheck` computes Oolite's star
 * glare at a pose's eye distance and says whether the background can carry it.
 *
 * The rule's shared pieces for the later plans: `e8CellRays` and
 * `e8DroppedBins` (E8's ray geometry), `kNodeWeights` and `fitScale` (the
 * scale fit), `ensembleMemberSeed`, `backgroundHdr`, `bandBinBound`,
 * `amplitudeVerdict` (T7) and `artefactCandidates` (A1, A2).
 */

import { z } from "zod";

import {
  DITHER_MEAN_LEVELS,
  ooliteHdrForLevel,
  ooliteLevelOfHdr,
} from "../../../src/render/oolite-output.js";

export type Vec3 = readonly [number, number, number];
export type Rgb = readonly [number, number, number];
/** A window position in pixels: x to the right, y down, pixel (i, j) centred at (i + 0.5, j + 0.5). */
export type WindowPoint = readonly [number, number];

/** An RGBA image as `decodeColourPng` returns it: rows top to bottom. */
export interface CaptureImage {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array;
}

/** The constants of the comparison rule (D-09). */
export interface SunCloseRule {
  /** E1: Oolite's `fovValue`, the horizontal field of view in degrees. */
  readonly FOV_VALUE_DEGREES: number;
  /** E1: the capture window's width. */
  readonly WINDOW_WIDTH_PX: number;
  /** E1: the capture window's height. */
  readonly WINDOW_HEIGHT_PX: number;
  /** E2: the width of a theta bin. */
  readonly ANGLE_BIN_DEGREES: number;
  /** E2: the number of azimuth sectors. */
  readonly AZIMUTH_SECTORS: number;
  /** E2: the pixels a cell needs to count. */
  readonly MIN_PIXELS_PER_CELL: number;
  /** E3: the counted sectors a bin needs. */
  readonly MIN_SECTORS: number;
  /** E1: the margin around the planet's angular radius. */
  readonly MASK_MARGIN_DEGREES: number;
  /** E1: the radius of the mask about the station-centre ray. */
  readonly STATION_MASK_DEGREES: number;
  /** D-09: the counted frames a pose needs in every session. */
  readonly MIN_FRAMES_PER_SESSION: number;
  /** D-09: the sessions (fresh Oolite starts) a pose needs. */
  readonly MIN_SESSIONS: number;
  /** D-09: the game seconds the probe holds a pose. */
  readonly HOLD_SECONDS: number;
  /** E4: the cap on the lag-1 autocorrelation. */
  readonly RHO1_CAP: number;
  /** E5, E7: the margin beyond the analytic ring-4 angle where the background starts. */
  readonly BACKGROUND_MARGIN_DEGREES: number;
  /** E6: the disc level window, from and to, relative to the analytic edge. */
  readonly EDGE_DISC_WINDOW_DEGREES: readonly [number, number];
  /** E6: the outside level window, from and to, relative to the analytic edge. */
  readonly EDGE_OUTSIDE_WINDOW_DEGREES: readonly [number, number];
  /** E6: the half-width of the crossing search about the analytic edge. */
  readonly EDGE_SEARCH_DEGREES: number;
  /** E6: the step of the walk along a sector's centre line (about a fifth of a pixel). */
  readonly EDGE_SAMPLE_STEP_DEGREES: number;
  /** E6, T1: the edge tolerance in pixels along the radial screen direction. */
  readonly EDGE_TOLERANCE_PX: number;
  /** E6: the sectors a pose's edge needs. */
  readonly MIN_EDGE_SECTORS: number;
  /** E8: the rays cast across a bin's width, per cell. */
  readonly WEGOLITE_RADIAL_SAMPLES: number;
  /** E8: the azimuth step between a cell's rays; it must divide the sector. */
  readonly WEGOLITE_AZIMUTH_STEP_DEGREES: number;
  /** T2: the ensemble members S of a Wegolite prediction. */
  readonly MIN_SEEDS: number;
  /** T2: the hash that turns a member number into its generator seed (`ensembleMemberSeed`). */
  readonly MEMBER_SEED_HASH: "murmur3-fmix32";
  /** T2: the whole wraps of the shimmer stage a simulated session warms up for, before its U. */
  readonly WARMUP_WRAPS: number;
  /** T2: the longest game-time tick of a replay advance (Oolite's `MINIMUM_GAME_TICK`). */
  readonly REPLAY_TICK_SECONDS: number;
  /** E8: the scales at which pass 1 evaluates every cell exactly. */
  readonly K_NODES: readonly number[];
  /** T2: the span the scale fit searches, the first and last of `K_NODES`. */
  readonly K_SEARCH: readonly [number, number];
  /** T2: the step of the scale fit's scan. */
  readonly K_SCAN_STEP: number;
  /** T2: the bracket width at which the scale fit's refinement stops. */
  readonly K_FIT_TOLERANCE: number;
  /** T2: the bounds of a system's fitted scale. */
  readonly K_PER_SYSTEM: readonly [number, number];
  /** T2: the bounds of the scale fitted over all systems' bins. */
  readonly K_POOLED: readonly [number, number];
  /** T2: the bins this close to the analytic disc edge leave the band test. */
  readonly EDGE_EXCLUSION_DEGREES: number;
  /** T2: the factor on the noise term of a bin's bound. */
  readonly BAND_SIGMA: number;
  /** T2: the floor of a bin's bound, before the quantisation term. */
  readonly BAND_FLOOR_LEVELS: number;
  /** T2, T4: how far a median of dithered 8-bit pixels lies from the mean model at most. */
  readonly MEDIAN_QUANTISATION_LEVELS: number;
  /**
   * T2: a background channel at or below this level is black. A black pixel
   * reads 0 or 1 after Oolite's dither, so a black channel's B lies in [0, 1].
   */
  readonly BLACK_BACKGROUND_MAX_LEVEL: number;
  /** T2: the positional term of a bin's bound, in pixels along the radius. */
  readonly BAND_POSITION_PX: number;
  /** T2: the fraction of a system's bin-channel tests that may exceed their bound. */
  readonly BAND_EXCEEDANCE_FRACTION: number;
  /** T2: no test may exceed its bound by more than this factor. */
  readonly BAND_EXCEEDANCE_MAX_FACTOR: number;
  /** T2: the largest RMS of a pose's residuals. */
  readonly BAND_RMS_LIMIT_LEVELS: number;
  /** T2: the seconds one shimmer variant's replay may take alone on the remote test machine. */
  readonly REPLAY_BUDGET_SECONDS: number;
  /** T2: the seconds the same replay may take within the remote full `test` run. */
  readonly REPLAY_BUDGET_LOADED_SECONDS: number;
  /** T4: the star-glare tolerance, before the quantisation term. */
  readonly GLARE_TOLERANCE_LEVELS: number;
  /** T5: a bin-channel at or above this level is saturated. */
  readonly SATURATED_MIN_LEVEL: number;
  /** T7: the ratio Q must stay within this factor of 1, either way. */
  readonly AMPLITUDE_RATIO_LIMIT: number;
  /** T7: the Oolite spread S_O a pose-channel needs for the ratio to gate it. */
  readonly AMPLITUDE_MIN_LEVELS: number;
  /** A1, A2: the smallest second difference of cell means that counts as a step. */
  readonly ARTEFACT_STEP_LEVELS: number;
  /** A1, A2: the factor on the second difference's standard error. */
  readonly ARTEFACT_SIGMA: number;
  /** A1: a bin triple this close to an analytic mean ring angle is skipped. */
  readonly RING_GUARD_DEGREES: number;
}

/** Freezes the rule and its arrays, so no caller can change a pinned constant. */
function frozenRule(rule: SunCloseRule): SunCloseRule {
  for (const value of Object.values(rule)) {
    if (Array.isArray(value)) Object.freeze(value);
  }
  return Object.freeze(rule);
}

/**
 * The comparison rule (D-09), pinned by plan 28-01 before any Wegolite
 * prediction existed. Nothing in it may be tuned after a prediction is seen:
 * a change goes to model consensus and is recorded under "Rule changes" in
 * 28-01-SUMMARY.md (`rule-guard.sh`). The fixture's `rule` block equals this
 * object. E1 to E7, the estimator that reads Oolite's shots, are in this
 * file's header.
 *
 * E8, the Wegolite sample set. For every counted Oolite cell of a pose (the
 * fixture's cell list) the prediction casts a fixed sub-grid of rays:
 * `WEGOLITE_RADIAL_SAMPLES` across the bin, at its start plus (k + 0.5) x
 * `ANGLE_BIN_DEGREES` / `WEGOLITE_RADIAL_SAMPLES`, and one per
 * `WEGOLITE_AZIMUTH_STEP_DEGREES` across the sector, at its start plus (m +
 * 0.5) x the step: `WEGOLITE_RADIAL_SAMPLES` x (360 / `AZIMUTH_SECTORS`) /
 * `WEGOLITE_AZIMUTH_STEP_DEGREES` rays per cell, 20 at the pinned values,
 * the floors the cost check's levers reached (the budget consensus of
 * 2026-12-15 pinned them and relaxed none). A ray whose window position
 * falls off the window or inside an E1 mask is dropped; a counted cell left
 * with no ray drops its whole bin from T2 and T7 on both sides, and the bin
 * then counts as dropped for T2's slope rule. `e8CellRays` and
 * `e8DroppedBins` implement this geometry once, for the audit here, the
 * shape test and the replay; a ray's direction is in the POSE line's Oolite
 * world axes. A cell's frame value at a scale k is the per-channel median of
 * its rays' own levels at k, never a median of their band values, because
 * Oolite's tone map mixes the channels. The replay runs twice with the same
 * member seeds. Pass 1 evaluates every cell exactly at the scales `K_NODES`
 * and keeps per bin and channel the mean over members, sessions and frames;
 * between the nodes M_W(k) is the polynomial through those means
 * (`kNodeWeights`), and that interpolant only steers the k fit. Pass 2
 * evaluates every cell exactly at the fitted k, and every verdict (T2, T3,
 * T5's second stage, T7) reads pass 2.
 *
 * T1, disc edge. |theta_W - theta_O| is at most the pose's tolerance angle,
 * the angle `EDGE_TOLERANCE_PX` subtend along the radius at the edge;
 * theta_W is ring 0 of Wegolite's arrays at the pose's eye distance.
 *
 * T2, band. The prediction runs E8, E3 and E4 on Wegolite's CPU arrays by
 * casting the E8 rays against the band and fan triangles in the per-frame
 * precomputed form: after every array rewrite each triangle's
 * ray-independent terms are computed once for the frame (every ray starts at
 * the eye), and both passes use them. A test pins that form against the
 * plain per-ray Moller-Trumbore form (the same hit set, values within 1e-12,
 * the same parallel-ray guard); falling back to the plain form is a rule
 * change. The prediction uses S = `MIN_SEEDS` ensemble members. A member
 * simulates as many sessions as the pose has in the fixture. Member m (1 to
 * S) draws from `createRanrot(ensembleMemberSeed(m))`, the hash
 * `MEMBER_SEED_HASH` of m (small integers make poor RANROT seeds); each
 * simulated session draws first its hue offset (two draws, 360 x 3 x 0.0038
 * x |U - U'| degrees), then U (one draw), then its refreshed shimmer values.
 * The session's hue offset replaces the shimmer's own system-seeded one, as
 * Oolite's launch redraw does. The session starts from the system's own
 * initial shimmer state, its clock at 0, and warms up for W =
 * (`WARMUP_WRAPS` + U) / speed seconds; a shimmer whose stage never wraps
 * warms up for U x its slowest period instead. Frame i sits at W +
 * `frameGameSeconds`[i]. Every advance, the warm-up and each gap between
 * frames, runs over game time in equal ticks of at most
 * `REPLAY_TICK_SECONDS`. M_W is the mean over the S members and s_W their
 * sample standard deviation (divisor S - 1). A sample's HDR is HDR(B) + (1 -
 * alpha_star) x k x band, and its level `ooliteLevelOfHdr` plus
 * `DITHER_MEAN_LEVELS`, capped at 255. HDR(B) is `backgroundHdr`: exactly 0
 * for a channel whose B is at most `BLACK_BACKGROUND_MAX_LEVEL`,
 * `ooliteHdrForLevel` of B - `DITHER_MEAN_LEVELS` above it. The black branch
 * is there because the tone map sends every grey HDR below 0.0032530 to
 * level 0, a black pixel reads 0 or 1 after the dither, and the plain
 * inverse would move a faint bin by several levels with the sign of the
 * dither's local bias alone. Declared residual: a sky in that dead zone, or
 * one whose level lies in (0, 1), reads like black and is modelled as black;
 * the clear colour is 0, the nebulae are off in the probe, and
 * `starGlareCheck` keeps a faint star glare out. A cell's and a window's
 * frame values are medians of dithered 8-bit pixels, each within
 * `MEDIAN_QUANTISATION_LEVELS` of the mean model; that term is added to T2's
 * floor and to T4's tolerance. A pose's T2 bins run from the analytic disc
 * edge plus `EDGE_EXCLUSION_DEGREES` to ring 4 plus
 * `BACKGROUND_MARGIN_DEGREES`. One scale k per system minimises the sum over
 * its T2 bins and channels of (M_O - M_W(k))^2 in displayed levels:
 * `fitScale` scans `K_SEARCH` in steps of `K_SCAN_STEP`, refines every local
 * minimum of the scan by a golden-section search to `K_FIT_TOLERANCE` (a tie
 * keeps the lower-k interval) and returns the refined k with the lowest
 * objective (a tie keeps the lower k). k must lie in `K_PER_SYSTEM`, and the
 * k fitted over all systems' bins in `K_POOLED`. These bounds, the level and
 * slope terms and the objective are the accepted 7 R fit's
 * (`tests/render/sun.test.ts`), so the two fits agree; the search span and
 * the minimiser are this rule's own. With the fitted k a bin-channel's bound
 * is `bandBinBound`: max(`BAND_FLOOR_LEVELS` + `MEDIAN_QUANTISATION_LEVELS`,
 * sqrt(`BAND_SIGMA`^2 (SE_O^2 + s_W^2) + (`BAND_POSITION_PX` x pixel angle x
 * slope)^2)). The slope is the central difference of M_W over the two
 * neighbouring bins when both are counted, else the one-sided difference
 * with the one counted neighbour; a bin with no counted neighbour has no
 * slope and leaves T2 altogether, the k fit as well as the bound test. Per
 * system at most max(1, floor(`BAND_EXCEEDANCE_FRACTION` x n)) of its n
 * tests may exceed their bound, none by more than
 * `BAND_EXCEEDANCE_MAX_FACTOR` times it, and every pose's RMS, pooled over
 * its T2 bins and channels, is at most `BAND_RMS_LIMIT_LEVELS`. One shimmer
 * variant's replay takes at most `REPLAY_BUDGET_SECONDS` alone on the remote
 * test machine and at most `REPLAY_BUDGET_LOADED_SECONDS` within the remote
 * full `test` run. Both are per variant, both are read from the test file
 * under Vitest without coverage, as the second stage of `npm test` runs it
 * after the covered suite has ended (V8 coverage slows the replay about six
 * times), and neither is asserted in a test: an overrun stops for model
 * consensus with the numbers. The replay's hooks and every case that reads
 * replay output set an explicit timeout as a hang detector, at least 5 times
 * its remote loaded reading and at least `REPLAY_BUDGET_SECONDS`.
 *
 * T3, behind the eye (`oresri-1p5R-side80`): T2 over every bin to the window
 * edge, through 90 degrees and beyond, and no confirmed artefact.
 *
 * T4, star glare. Per channel |M_O - L_W| is at most
 * `GLARE_TOLERANCE_LEVELS` + `MEDIAN_QUANTISATION_LEVELS`, L_W the level of
 * HDR(B) x (1 - alpha) + disc x alpha plus `DITHER_MEAN_LEVELS`, B the
 * window median of `lave-away-200`.
 *
 * T5, saturation, in two stages so the bin set never depends on k: while
 * fitting, a bin-channel leaves the fit when M_O is at or above
 * `SATURATED_MIN_LEVEL`; with the fitted k it leaves the bound test, the
 * exceedance count, the RMS and T7 when M_O or M_W(k) is.
 *
 * T6. A failed T1 to T4 or T7 is a contradiction between Wegolite and
 * Oolite: it is reported with its numbers, and no tolerance is widened.
 *
 * T7, shimmer amplitude. Per T2 bin and channel sd_O is the fixture's
 * per-session frame standard deviation pooled with (n_s - 1) weights, and
 * sd_W the same estimator on the replay: each simulated session's standard
 * deviation taken within that session, pooled over every session of every
 * member, never one spread over all members' frames. Per pose and channel Q
 * = sqrt(sum sd_W^2 / sum sd_O^2), S_O = sqrt(mean sd_O^2) and S_W =
 * sqrt(mean sd_W^2). The fixture's `amplitudeGate` lists the pose-channels
 * whose S_O was at least `AMPLITUDE_MIN_LEVELS` before pinning (over the T2
 * bins, T3's bins for the behind-the-eye pose); the list is binding. A
 * listed pose-channel whose run-time S_O is still that large fails when Q
 * lies outside [1 / `AMPLITUDE_RATIO_LIMIT`, `AMPLITUDE_RATIO_LIMIT`]; a
 * listed one whose run-time S_O fell below it, and any unlisted one, fails
 * when S_W is at least 2 x `AMPLITUDE_MIN_LEVELS`. Q is null when S_O is 0.
 * A pose-channel with no bin left reports `no-bins`. For a shimmer that
 * never wraps T7 is report-only: `amplitudeVerdict` returns `reported` from
 * every branch that has bins.
 *
 * Artefact audit (D-04), on the cell means M_c and their SE_c. A1: within
 * one sector the second difference D over three counted cells of consecutive
 * bins, a candidate when |D| exceeds max(`ARTEFACT_STEP_LEVELS`,
 * `ARTEFACT_SIGMA` x sqrt(SE_c^2 + 4 SE_c^2 + SE_c^2)); a triple within
 * `RING_GUARD_DEGREES` of an analytic mean ring angle is skipped. A2: the
 * same across three adjacent counted sectors at one bin. A3: each candidate
 * is looked at in its shots, and the fixture's `artefactAudit` holds a
 * verdict per band pose.
 */
export const SUN_CLOSE_RULE: SunCloseRule = frozenRule({
  FOV_VALUE_DEGREES: 57.2,
  WINDOW_WIDTH_PX: 1280,
  WINDOW_HEIGHT_PX: 720,
  ANGLE_BIN_DEGREES: 0.25,
  AZIMUTH_SECTORS: 24,
  MIN_PIXELS_PER_CELL: 20,
  MIN_SECTORS: 2,
  MASK_MARGIN_DEGREES: 0.5,
  STATION_MASK_DEGREES: 1,
  MIN_FRAMES_PER_SESSION: 12,
  MIN_SESSIONS: 2,
  HOLD_SECONDS: 60,
  RHO1_CAP: 0.9,
  BACKGROUND_MARGIN_DEGREES: 1,
  EDGE_DISC_WINDOW_DEGREES: [-2, -1],
  EDGE_OUTSIDE_WINDOW_DEGREES: [1, 1.5],
  EDGE_SEARCH_DEGREES: 1,
  EDGE_SAMPLE_STEP_DEGREES: 0.01,
  EDGE_TOLERANCE_PX: 2,
  MIN_EDGE_SECTORS: 2,
  WEGOLITE_RADIAL_SAMPLES: 2,
  WEGOLITE_AZIMUTH_STEP_DEGREES: 1.5,
  MIN_SEEDS: 16,
  MEMBER_SEED_HASH: "murmur3-fmix32",
  WARMUP_WRAPS: 2,
  REPLAY_TICK_SECONDS: 0.25,
  K_NODES: [0.8, 1.0, 1.2],
  K_SEARCH: [0.8, 1.2],
  K_SCAN_STEP: 0.01,
  K_FIT_TOLERANCE: 1e-4,
  K_PER_SYSTEM: [0.85, 1.15],
  K_POOLED: [0.93, 1.07],
  EDGE_EXCLUSION_DEGREES: 0.5,
  BAND_SIGMA: 3,
  BAND_FLOOR_LEVELS: 1,
  MEDIAN_QUANTISATION_LEVELS: 0.5,
  BLACK_BACKGROUND_MAX_LEVEL: 1,
  BAND_POSITION_PX: 1,
  BAND_EXCEEDANCE_FRACTION: 0.01,
  BAND_EXCEEDANCE_MAX_FACTOR: 2,
  BAND_RMS_LIMIT_LEVELS: 4,
  REPLAY_BUDGET_SECONDS: 100,
  REPLAY_BUDGET_LOADED_SECONDS: 180,
  GLARE_TOLERANCE_LEVELS: 1,
  SATURATED_MIN_LEVEL: 254,
  AMPLITUDE_RATIO_LIMIT: 2,
  AMPLITUDE_MIN_LEVELS: 1,
  ARTEFACT_STEP_LEVELS: 10,
  ARTEFACT_SIGMA: 5,
  RING_GUARD_DEGREES: 0.5,
});

const RADIANS_PER_DEGREE = Math.PI / 180;

/**
 * E1's projection. Oolite's in-flight frustum has a half-width tangent of
 * tan(fovValue / 2) (`Universe.m:4440-4449`), so the focal length follows from
 * the horizontal field of view and the window's half-width.
 */
export const SUN_CLOSE_VIEW = {
  width: SUN_CLOSE_RULE.WINDOW_WIDTH_PX,
  height: SUN_CLOSE_RULE.WINDOW_HEIGHT_PX,
  fovValueDegrees: SUN_CLOSE_RULE.FOV_VALUE_DEGREES,
  focalLengthPx:
    SUN_CLOSE_RULE.WINDOW_WIDTH_PX /
    2 /
    Math.tan((SUN_CLOSE_RULE.FOV_VALUE_DEGREES / 2) * RADIANS_PER_DEGREE),
  principalPoint: [
    SUN_CLOSE_RULE.WINDOW_WIDTH_PX / 2,
    SUN_CLOSE_RULE.WINDOW_HEIGHT_PX / 2,
  ],
} as const;

/** What the reader needs of a pose to turn a pixel into a ray. */
export interface PoseGeometry {
  /** The camera position (the `POSE` line's `eye=`). */
  readonly eye: Vec3;
  /** The sun's centre. */
  readonly sun: Vec3;
  /** The camera basis: `player.ship.vectorRight`, `vectorUp` and `vectorForward`. */
  readonly right: Vec3;
  readonly up: Vec3;
  readonly forward: Vec3;
}

/** A parsed `POSE` line of the probe (`wegolite-sun-close` 0.1.0). */
export interface CapturedPose extends PoseGeometry {
  readonly serial: number;
  readonly name: string;
  /** The eye's distance from the sun's centre in sun radii, as the probe was told. */
  readonly eyeRadii: number;
  /** The game seconds the pose is held. */
  readonly holdSeconds: number;
  /** Oolite's game clock (`clock.absoluteSeconds`) at the start of the pose. */
  readonly clock: number;
  /** The probe's frame-callback count at the start of the pose. */
  readonly frames: number;
  /** The ship position. */
  readonly ship: Vec3;
  /** Oolite's `viewPositionForward`, in the ship basis. */
  readonly viewOffset: Vec3;
  readonly planet: Vec3;
  readonly planetRadius: number;
  readonly station: Vec3;
  readonly stationRadius: number;
}

function subtract(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function scaled(a: Vec3, k: number): Vec3 {
  return [a[0] * k, a[1] * k, a[2] * k];
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function length(a: Vec3): number {
  return Math.sqrt(dot(a, a));
}

function unit(a: Vec3): Vec3 {
  const size = length(a);
  if (!(size > 0)) throw new Error("a zero vector has no direction");
  return scaled(a, 1 / size);
}

/** The basis of theta and phi: the sun-centre ray and the two azimuth axes across it. */
interface SunAxes {
  readonly toSun: Vec3;
  /** phi = 0: the camera up vector's projection across the sun-centre ray. */
  readonly zeroAzimuth: Vec3;
  /** phi = 90 degrees: the camera's right when the sun is on the axis. */
  readonly quarterAzimuth: Vec3;
}

function sunAxes(pose: PoseGeometry): SunAxes {
  const toSun = unit(subtract(pose.sun, pose.eye));
  const across = subtract(pose.up, scaled(toSun, dot(pose.up, toSun)));
  if (length(across) < 1e-6) {
    throw new Error(
      "the camera up vector lies along the sun-centre ray: the azimuth is undefined",
    );
  }
  const zeroAzimuth = unit(across);
  return { toSun, zeroAzimuth, quarterAzimuth: cross(zeroAzimuth, toSun) };
}

/** The unit direction of the ray through a window position, in the pose's world axes. */
export function rayDirection(pose: PoseGeometry, point: WindowPoint): Vec3 {
  const f = SUN_CLOSE_VIEW.focalLengthPx;
  const cx = (point[0] - SUN_CLOSE_VIEW.principalPoint[0]) / f;
  const cy = -(point[1] - SUN_CLOSE_VIEW.principalPoint[1]) / f;
  return unit([
    pose.right[0] * cx + pose.up[0] * cy + pose.forward[0],
    pose.right[1] * cx + pose.up[1] * cy + pose.forward[1],
    pose.right[2] * cx + pose.up[2] * cy + pose.forward[2],
  ]);
}

/** The window position a world direction projects to, or null when it does not lie ahead of the camera. */
export function windowPointOfDirection(
  pose: PoseGeometry,
  direction: Vec3,
): WindowPoint | null {
  const ahead = dot(direction, pose.forward);
  if (!(ahead > 1e-9)) return null;
  const f = SUN_CLOSE_VIEW.focalLengthPx;
  return [
    SUN_CLOSE_VIEW.principalPoint[0] + (f * dot(direction, pose.right)) / ahead,
    SUN_CLOSE_VIEW.principalPoint[1] - (f * dot(direction, pose.up)) / ahead,
  ];
}

/** The world direction at the angle theta from the sun-centre ray and the azimuth phi about it. */
export function directionAtAngles(
  pose: PoseGeometry,
  thetaDegrees: number,
  phiDegrees: number,
): Vec3 {
  const axes = sunAxes(pose);
  return directionFromAxes(axes, thetaDegrees, phiDegrees);
}

function directionFromAxes(
  axes: SunAxes,
  thetaDegrees: number,
  phiDegrees: number,
): Vec3 {
  const theta = thetaDegrees * RADIANS_PER_DEGREE;
  const phi = phiDegrees * RADIANS_PER_DEGREE;
  const sinTheta = Math.sin(theta);
  const a = sinTheta * Math.cos(phi);
  const b = sinTheta * Math.sin(phi);
  const c = Math.cos(theta);
  return [
    axes.toSun[0] * c + axes.zeroAzimuth[0] * a + axes.quarterAzimuth[0] * b,
    axes.toSun[1] * c + axes.zeroAzimuth[1] * a + axes.quarterAzimuth[1] * b,
    axes.toSun[2] * c + axes.zeroAzimuth[2] * a + axes.quarterAzimuth[2] * b,
  ];
}

function angleBetweenDegrees(a: Vec3, b: Vec3): number {
  return Math.atan2(length(cross(a, b)), dot(a, b)) / RADIANS_PER_DEGREE;
}

/** E1's theta: the angle in degrees between the ray through a window position and the sun-centre ray. */
export function rayAngleDegrees(
  pose: PoseGeometry,
  point: WindowPoint,
): number {
  return angleBetweenDegrees(rayDirection(pose, point), sunAxes(pose).toSun);
}

/**
 * E1's phi: the azimuth in degrees, in [0, 360), of the ray through a window
 * position about the sun-centre ray, from the projection of the camera up
 * vector.
 */
export function azimuthDegrees(pose: PoseGeometry, point: WindowPoint): number {
  const axes = sunAxes(pose);
  const ray = rayDirection(pose, point);
  return azimuthOf(axes, ray);
}

function azimuthOf(axes: SunAxes, ray: Vec3): number {
  const degrees =
    Math.atan2(dot(ray, axes.quarterAzimuth), dot(ray, axes.zeroAzimuth)) /
    RADIANS_PER_DEGREE;
  return degrees < 0 ? degrees + 360 : degrees;
}

/**
 * Oolite's mean ring radii in sun radii (`OOSunEntity.m:459-545` at its time
 * means): 1, (1 + w/15)(1 + 0.02 b), (1 + w/3)(1 + 0.01 b),
 * (1 + w/1.5)(1 + 0.02 b / 3) and 1 + w, with the corona width
 * w = 8 x max(corona_flare, 0.01) (`:672-675`) and b = corona_hues clamped to
 * [0, 1].
 */
export function meanRingRadii(corona: {
  readonly coronaFlare: number;
  readonly coronaHues: number;
}): readonly [number, number, number, number, number] {
  const w = 8 * Math.max(corona.coronaFlare, 0.01);
  const b = Math.min(1, Math.max(0, corona.coronaHues));
  return [
    1,
    (1 + w / 15) * (1 + 0.02 * b),
    (1 + w / 3) * (1 + 0.01 * b),
    (1 + w / 1.5) * (1 + (0.02 * b) / 3),
    1 + w,
  ];
}

/**
 * The angle in degrees, from the sun-centre ray, at which Oolite draws a ring
 * of radius `ringRadii` sun radii for an eye `eyeRadii` sun radii from the
 * sun's centre: atan(r d / (d^2 - r^2)), the billboard ring Oolite scales
 * (`OOSunEntity.m:243`, 28-RESEARCH.md "Ring angles"). A ring wider than the
 * eye's distance lies behind the eye, beyond 90 degrees.
 */
export function ringAngleDegrees(eyeRadii: number, ringRadii: number): number {
  return (
    Math.atan2(
      ringRadii * eyeRadii,
      eyeRadii * eyeRadii - ringRadii * ringRadii,
    ) / RADIANS_PER_DEGREE
  );
}

const Finite = z.number().refine(Number.isFinite, "not a finite number");
const NumberText = z
  .string()
  .regex(
    /^-?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i,
    "not a number as String() prints it",
  )
  .transform(Number)
  .pipe(Finite);
const VectorText = z
  .string()
  .transform((text) => text.split(","))
  .pipe(z.tuple([NumberText, NumberText, NumberText]));
const CountText = z
  .string()
  .regex(/^(0|[1-9]\d*)$/, "not a count")
  .transform(Number);

const POSE_FIELDS = [
  "serial",
  "name",
  "eyeRadii",
  "hold",
  "clock",
  "frames",
  "eye",
  "ship",
  "sun",
  "right",
  "up",
  "forward",
  "viewOffset",
  "planet",
  "planetRadius",
  "station",
  "stationRadius",
] as const;

const PoseLineFields = z
  .object({
    serial: CountText,
    name: z.string().regex(/^[A-Za-z0-9_-]+$/),
    eyeRadii: NumberText,
    hold: NumberText,
    clock: NumberText,
    frames: CountText,
    eye: VectorText,
    ship: VectorText,
    sun: VectorText,
    right: VectorText,
    up: VectorText,
    forward: VectorText,
    viewOffset: VectorText,
    planet: VectorText,
    planetRadius: NumberText,
    station: VectorText,
    stationRadius: NumberText,
  })
  .strict();

/** The largest distance in metres between the logged eye and ship + viewOffset in the logged basis. */
const EYE_OFFSET_TOLERANCE_M = 0.01;
/** How far the logged basis may be from orthonormal (the vectors are logged from 32-bit floats). */
const BASIS_TOLERANCE = 1e-5;

/**
 * Parses the probe's `POSE serial=<n> name=<name> ...` line (with or without
 * the log's time and tag before it). Throws on a malformed or truncated line,
 * on a basis that is not orthonormal, and on a line whose `eye` minus `ship`
 * differs from `viewOffset` taken in the logged basis (offset.x x right +
 * offset.y x up + offset.z x forward, as `viewpointPosition` builds it,
 * `PlayerEntity.m:3938-3957`) by more than 0.01 m: the eye E1 uses must be the
 * camera's.
 */
export function parsePoseLine(line: string): CapturedPose {
  const start = /(?:^|\s)POSE (serial=.*)$/.exec(line.trimEnd());
  const body = start?.[1];
  if (body === undefined) throw new Error(`not a POSE line: ${line}`);
  const tokens = body.split(" ");
  if (tokens.length !== POSE_FIELDS.length) {
    throw new Error(
      `a POSE line has ${String(POSE_FIELDS.length)} fields, this one ${String(tokens.length)}: ${line}`,
    );
  }
  const fields: Record<string, string> = {};
  tokens.forEach((token, index) => {
    const key = POSE_FIELDS[index] ?? "";
    if (!token.startsWith(`${key}=`)) {
      throw new Error(
        `field ${String(index + 1)} of a POSE line is ${key}=: ${line}`,
      );
    }
    fields[key] = token.slice(key.length + 1);
  });
  const parsed = PoseLineFields.safeParse(fields);
  if (!parsed.success) {
    throw new Error(`malformed POSE line (${parsed.error.message}): ${line}`);
  }
  const { hold, ...rest } = parsed.data;
  const pose: CapturedPose = { ...rest, holdSeconds: hold };

  const basis = [pose.right, pose.up, pose.forward] as const;
  basis.forEach((axis, i) => {
    basis.forEach((other, j) => {
      const expected = i === j ? 1 : 0;
      if (Math.abs(dot(axis, other) - expected) > BASIS_TOLERANCE) {
        throw new Error(`the basis of a POSE line is not orthonormal: ${line}`);
      }
    });
  });
  const offset = subtract(pose.eye, pose.ship);
  const expectedOffset: Vec3 = [
    pose.right[0] * pose.viewOffset[0] +
      pose.up[0] * pose.viewOffset[1] +
      pose.forward[0] * pose.viewOffset[2],
    pose.right[1] * pose.viewOffset[0] +
      pose.up[1] * pose.viewOffset[1] +
      pose.forward[1] * pose.viewOffset[2],
    pose.right[2] * pose.viewOffset[0] +
      pose.up[2] * pose.viewOffset[1] +
      pose.forward[2] * pose.viewOffset[2],
  ];
  const miss = length(subtract(offset, expectedOffset));
  if (!(miss <= EYE_OFFSET_TOLERANCE_M)) {
    throw new Error(
      `the eye of a POSE line is ${String(miss)} m from ship + viewOffset in the logged basis: ${line}`,
    );
  }
  return pose;
}

/** A direction and the cosine of the angle within which E1 drops a ray. */
interface Mask {
  readonly direction: Vec3;
  readonly cosLimit: number;
}

function masksOf(pose: CapturedPose, rule: SunCloseRule): readonly Mask[] {
  const toPlanet = subtract(pose.planet, pose.eye);
  const planetDistance = length(toPlanet);
  if (!(planetDistance > pose.planetRadius)) {
    throw new Error("the eye lies inside the planet");
  }
  const planetLimit =
    Math.asin(pose.planetRadius / planetDistance) / RADIANS_PER_DEGREE +
    rule.MASK_MARGIN_DEGREES;
  return [
    {
      direction: unit(toPlanet),
      cosLimit: Math.cos(planetLimit * RADIANS_PER_DEGREE),
    },
    {
      direction: unit(subtract(pose.station, pose.eye)),
      cosLimit: Math.cos(rule.STATION_MASK_DEGREES * RADIANS_PER_DEGREE),
    },
  ];
}

function isMasked(masks: readonly Mask[], ray: Vec3): boolean {
  return masks.some((mask) => dot(ray, mask.direction) > mask.cosLimit);
}

function requireWindow(image: CaptureImage): void {
  if (
    image.width !== SUN_CLOSE_VIEW.width ||
    image.height !== SUN_CLOSE_VIEW.height ||
    image.data.length !== image.width * image.height * 4
  ) {
    throw new Error(
      `the reader takes ${String(SUN_CLOSE_VIEW.width)} x ${String(SUN_CLOSE_VIEW.height)} RGBA images, not ${String(image.width)} x ${String(image.height)}`,
    );
  }
}

/** A counted cell: a theta bin and an azimuth sector holding enough unmasked pixels. */
export interface CountedCell {
  readonly bin: number;
  readonly sector: number;
  readonly pixelCount: number;
}

/** A kept bin and its counted cells, as indexes into `PoseCells.cells`. */
export interface CountedBin {
  readonly bin: number;
  readonly cells: readonly number[];
}

/** A pose's cells and bins (E1 mask, E2, E3). The pose is held, so one set serves every frame. */
export interface PoseCells {
  /** The counted cells of the kept bins, by bin and then sector. */
  readonly cells: readonly CountedCell[];
  /** The kept bins, ascending. */
  readonly bins: readonly CountedBin[];
  /** Cell i owns `pixels[pixelStart[i]]` to `pixels[pixelStart[i + 1] - 1]`. */
  readonly pixelStart: Uint32Array;
  /** Pixel indexes (row x width + column), grouped by cell. */
  readonly pixels: Uint32Array;
}

interface ViewOfCells {
  readonly geometry: PoseGeometry;
  readonly masks: readonly Mask[];
}

function cellsOfView(view: ViewOfCells, rule: SunCloseRule): PoseCells {
  const { width, height } = SUN_CLOSE_VIEW;
  const axes = sunAxes(view.geometry);
  const sectors = rule.AZIMUTH_SECTORS;
  const sectorDegrees = 360 / sectors;
  const binCount = Math.ceil(180 / rule.ANGLE_BIN_DEGREES) + 1;
  const cellOfPixel = new Int32Array(width * height).fill(-1);
  const counts = new Uint32Array(binCount * sectors);
  for (let row = 0; row < height; row += 1) {
    for (let column = 0; column < width; column += 1) {
      const ray = rayDirection(view.geometry, [column + 0.5, row + 0.5]);
      if (isMasked(view.masks, ray)) continue;
      const theta = angleBetweenDegrees(ray, axes.toSun);
      const bin = Math.floor(theta / rule.ANGLE_BIN_DEGREES);
      const sector = Math.min(
        sectors - 1,
        Math.floor(azimuthOf(axes, ray) / sectorDegrees),
      );
      const cell = bin * sectors + sector;
      cellOfPixel[row * width + column] = cell;
      counts[cell] = (counts[cell] ?? 0) + 1;
    }
  }

  const cells: CountedCell[] = [];
  const bins: CountedBin[] = [];
  const indexOfCell = new Int32Array(binCount * sectors).fill(-1);
  for (let bin = 0; bin < binCount; bin += 1) {
    const counted: number[] = [];
    for (let sector = 0; sector < sectors; sector += 1) {
      if ((counts[bin * sectors + sector] ?? 0) >= rule.MIN_PIXELS_PER_CELL) {
        counted.push(sector);
      }
    }
    if (counted.length < rule.MIN_SECTORS) continue;
    const members: number[] = [];
    for (const sector of counted) {
      indexOfCell[bin * sectors + sector] = cells.length;
      members.push(cells.length);
      cells.push({
        bin,
        sector,
        pixelCount: counts[bin * sectors + sector] ?? 0,
      });
    }
    bins.push({ bin, cells: members });
  }

  const pixelStart = new Uint32Array(cells.length + 1);
  cells.forEach((cell, index) => {
    pixelStart[index + 1] = (pixelStart[index] ?? 0) + cell.pixelCount;
  });
  const pixels = new Uint32Array(pixelStart[cells.length] ?? 0);
  const next = pixelStart.slice(0, cells.length);
  for (let pixel = 0; pixel < cellOfPixel.length; pixel += 1) {
    const cell = cellOfPixel[pixel] ?? -1;
    if (cell < 0) continue;
    const index = indexOfCell[cell] ?? -1;
    if (index < 0) continue;
    const at = next[index] ?? 0;
    pixels[at] = pixel;
    next[index] = at + 1;
  }
  return { cells, bins, pixelStart, pixels };
}

/** The cells and bins of a captured pose: E1's masks, E2's cells and E3's bin selection. */
export function poseCells(
  pose: CapturedPose,
  rule: SunCloseRule = SUN_CLOSE_RULE,
): PoseCells {
  return cellsOfView({ geometry: pose, masks: masksOf(pose, rule) }, rule);
}

const LEVELS = 256;

/** The median of the levels a histogram counts: the mean of the two middle values for an even count. */
function histogramMedian(histogram: Uint32Array, count: number): number {
  const lowerRank = (count - 1) >> 1;
  const upperRank = count >> 1;
  let seen = 0;
  let lower = -1;
  for (let level = 0; level < LEVELS; level += 1) {
    seen += histogram[level] ?? 0;
    if (lower < 0 && seen > lowerRank) lower = level;
    if (seen > upperRank) return (lower + level) / 2;
  }
  throw new Error("a median needs at least one pixel");
}

function channelMedians(
  image: CaptureImage,
  pixels: Uint32Array,
  from: number,
  to: number,
): Rgb {
  const histogram = new Uint32Array(LEVELS * 3);
  for (let i = from; i < to; i += 1) {
    const at = (pixels[i] ?? 0) * 4;
    const r = image.data[at] ?? 0;
    const g = image.data[at + 1] ?? 0;
    const b = image.data[at + 2] ?? 0;
    histogram[r] = (histogram[r] ?? 0) + 1;
    histogram[LEVELS + g] = (histogram[LEVELS + g] ?? 0) + 1;
    histogram[2 * LEVELS + b] = (histogram[2 * LEVELS + b] ?? 0) + 1;
  }
  const count = to - from;
  return [
    histogramMedian(histogram.subarray(0, LEVELS), count),
    histogramMedian(histogram.subarray(LEVELS, 2 * LEVELS), count),
    histogramMedian(histogram.subarray(2 * LEVELS, 3 * LEVELS), count),
  ];
}

/** One frame read through a pose's cells: E2's cell medians and E3's bin means. */
export interface FrameProfile {
  /** Per counted cell (the order of `PoseCells.cells`): the per-channel median of its pixels. */
  readonly cellLevels: readonly Rgb[];
  /** Per kept bin (the order of `PoseCells.bins`): the mean over its counted sectors. */
  readonly binLevels: readonly Rgb[];
}

/** Reads one frame: per counted cell the per-channel median (E2), per kept bin the mean over its sectors (E3). */
export function frameProfile(input: {
  readonly image: CaptureImage;
  readonly cells: PoseCells;
}): FrameProfile {
  const { image, cells } = input;
  requireWindow(image);
  const cellLevels = cells.cells.map((_, index) =>
    channelMedians(
      image,
      cells.pixels,
      cells.pixelStart[index] ?? 0,
      cells.pixelStart[index + 1] ?? 0,
    ),
  );
  const binLevels = cells.bins.map((bin): Rgb => {
    const sum = [0, 0, 0];
    for (const index of bin.cells) {
      const level = cellLevels[index] ?? [0, 0, 0];
      sum[0] = (sum[0] ?? 0) + level[0];
      sum[1] = (sum[1] ?? 0) + level[1];
      sum[2] = (sum[2] ?? 0) + level[2];
    }
    const n = bin.cells.length;
    return [(sum[0] ?? 0) / n, (sum[1] ?? 0) / n, (sum[2] ?? 0) / n];
  });
  return { cellLevels, binLevels };
}

/** E4 for one session's frame series. */
export interface SessionStatistics {
  /** n_s: the frames. */
  readonly n: number;
  /** M_s. */
  readonly mean: number;
  /** sd_s: the sample standard deviation (divisor n_s - 1). */
  readonly sd: number;
  /** rho1_s: the lag-1 autocorrelation about M_s, capped, 0 when negative. */
  readonly rho1: number;
  /** SE_s = (sd_s / sqrt(n_s)) x sqrt((1 + rho1_s) / (1 - rho1_s)). */
  readonly se: number;
}

/** E4 for a quantity observed in one or more sessions. */
export interface SeriesStatistics {
  /** N = sum n_s. */
  readonly n: number;
  /** M = sum (n_s M_s) / N. */
  readonly mean: number;
  /** SE = sqrt(sum (n_s^2 SE_s^2)) / N. */
  readonly se: number;
  /** The within-session spread: sqrt(sum (n_s - 1) sd_s^2 / sum (n_s - 1)), as T7 pools it. */
  readonly sd: number;
  readonly sessions: readonly SessionStatistics[];
}

function sessionStatistics(
  series: readonly number[],
  rule: SunCloseRule,
): SessionStatistics {
  const n = series.length;
  if (n < 2) throw new Error("E4 needs at least 2 frames in a session");
  const mean = series.reduce((sum, value) => sum + value, 0) / n;
  let squares = 0;
  let lagged = 0;
  series.forEach((value, index) => {
    const deviation = value - mean;
    squares += deviation * deviation;
    const following = series[index + 1];
    if (following !== undefined) lagged += deviation * (following - mean);
  });
  const sd = Math.sqrt(squares / (n - 1));
  const rawRho1 = squares > 0 ? lagged / squares : 0;
  const rho1 = Math.min(rule.RHO1_CAP, Math.max(0, rawRho1));
  const se = (sd / Math.sqrt(n)) * Math.sqrt((1 + rho1) / (1 - rho1));
  return { n, mean, sd, rho1, se };
}

/** E4: each session's statistics of a frame series and their combination by frame count. */
export function seriesStatistics(
  sessionSeries: readonly (readonly number[])[],
  rule: SunCloseRule = SUN_CLOSE_RULE,
): SeriesStatistics {
  if (sessionSeries.length === 0) throw new Error("E4 needs a session");
  const sessions = sessionSeries.map((series) =>
    sessionStatistics(series, rule),
  );
  let n = 0;
  let weighted = 0;
  let seSquares = 0;
  let spread = 0;
  let freedom = 0;
  for (const session of sessions) {
    n += session.n;
    weighted += session.n * session.mean;
    seSquares += session.n * session.n * session.se * session.se;
    spread += (session.n - 1) * session.sd * session.sd;
    freedom += session.n - 1;
  }
  return {
    n,
    mean: weighted / n,
    se: Math.sqrt(seSquares) / n,
    sd: Math.sqrt(spread / freedom),
    sessions,
  };
}

/** E4 per channel. */
export type ChannelStatistics = readonly [
  SeriesStatistics,
  SeriesStatistics,
  SeriesStatistics,
];

const CHANNELS = [0, 1, 2] as const;

/** E4 on each channel of a series of colours, per session. */
export function colourStatistics(
  sessionSeries: readonly (readonly Rgb[])[],
  rule: SunCloseRule = SUN_CLOSE_RULE,
): ChannelStatistics {
  const channel = (c: 0 | 1 | 2): SeriesStatistics =>
    seriesStatistics(
      sessionSeries.map((series) => series.map((colour) => colour[c])),
      rule,
    );
  return [channel(0), channel(1), channel(2)];
}

/** A pose's statistics: E4 on every kept bin and on every counted cell. */
export interface PoseProfile {
  readonly bins: readonly {
    readonly bin: number;
    /** The counted sectors the bin's value averages. */
    readonly sectors: number;
    readonly statistics: ChannelStatistics;
  }[];
  readonly cells: readonly {
    readonly bin: number;
    readonly sector: number;
    /** M_c, SE_c and sd_c per channel (`mean`, `se` and `sd`). */
    readonly statistics: ChannelStatistics;
  }[];
}

/**
 * E4 for a pose: `sessions` holds, per session, the frames `frameProfile` read
 * through `cells`. Sessions combine by frame count.
 */
export function poseProfile(input: {
  readonly cells: PoseCells;
  readonly sessions: readonly (readonly FrameProfile[])[];
  readonly rule?: SunCloseRule;
}): PoseProfile {
  const rule = input.rule ?? SUN_CLOSE_RULE;
  const { cells, sessions } = input;
  return {
    bins: cells.bins.map((bin, index) => ({
      bin: bin.bin,
      sectors: bin.cells.length,
      statistics: colourStatistics(
        sessions.map((frames) =>
          frames.map((frame) => frame.binLevels[index] ?? [NaN, NaN, NaN]),
        ),
        rule,
      ),
    })),
    cells: cells.cells.map((cell, index) => ({
      bin: cell.bin,
      sector: cell.sector,
      statistics: colourStatistics(
        sessions.map((frames) =>
          frames.map((frame) => frame.cellLevels[index] ?? [NaN, NaN, NaN]),
        ),
        rule,
      ),
    })),
  };
}

/** The median of a list: the mean of the two middle values for an even count. */
export function medianOf(values: readonly number[]): number {
  if (values.length === 0) throw new Error("a median needs a value");
  const sorted = [...values].sort((a, b) => a - b);
  const upper = sorted.length >> 1;
  const lower = (sorted.length - 1) >> 1;
  return ((sorted[lower] ?? NaN) + (sorted[upper] ?? NaN)) / 2;
}

/** The green level at a window position by bilinear interpolation between pixel centres, or null off the window. */
function greenAt(image: CaptureImage, point: WindowPoint): number | null {
  const u = point[0] - 0.5;
  const v = point[1] - 0.5;
  const column = Math.floor(u);
  const row = Math.floor(v);
  if (
    column < 0 ||
    row < 0 ||
    column + 1 >= image.width ||
    row + 1 >= image.height
  ) {
    return null;
  }
  const fu = u - column;
  const fv = v - row;
  const green = (c: number, r: number): number =>
    image.data[(r * image.width + c) * 4 + 1] ?? 0;
  return (
    green(column, row) * (1 - fu) * (1 - fv) +
    green(column + 1, row) * fu * (1 - fv) +
    green(column, row + 1) * (1 - fu) * fv +
    green(column + 1, row + 1) * fu * fv
  );
}

/** E6's result for one frame. */
export interface DiscEdge {
  /** Oolite's analytic ring-0 angle atan(R d / (d^2 - R^2)). */
  readonly analyticDegrees: number;
  /** The mean edge over the sectors, or null with fewer than `MIN_EDGE_SECTORS`. */
  readonly edgeDegrees: number | null;
  /** The angle `EDGE_TOLERANCE_PX` subtend radially at the edge: the smallest over the sectors. */
  readonly toleranceDegrees: number | null;
  readonly sectors: readonly {
    readonly sector: number;
    readonly edgeDegrees: number;
  }[];
}

/**
 * E6: the disc edge of one frame. Per sector, along its centre line: the disc
 * level is the median green over the disc window inside the analytic edge, the
 * outside level the median over the outside window, and the edge the first
 * crossing of their midpoint within the search window, by linear
 * interpolation. A sector with no crossing, or with no sample on the window in
 * either level window, is dropped.
 */
export function discEdge(input: {
  readonly image: CaptureImage;
  readonly pose: CapturedPose;
  readonly rule?: SunCloseRule;
}): DiscEdge {
  const rule = input.rule ?? SUN_CLOSE_RULE;
  const { image, pose } = input;
  requireWindow(image);
  const axes = sunAxes(pose);
  const masks = masksOf(pose, rule);
  const analyticDegrees = ringAngleDegrees(pose.eyeRadii, 1);
  const step = rule.EDGE_SAMPLE_STEP_DEGREES;
  const sectorDegrees = 360 / rule.AZIMUTH_SECTORS;

  const pointAt = (theta: number, phi: number): WindowPoint | null => {
    const ray = directionFromAxes(axes, theta, phi);
    if (isMasked(masks, ray)) return null;
    return windowPointOfDirection(pose, ray);
  };
  const sample = (theta: number, phi: number): number | null => {
    const point = pointAt(theta, phi);
    return point === null ? null : greenAt(image, point);
  };
  const levelOver = (
    window: readonly [number, number],
    phi: number,
  ): number | null => {
    const values: number[] = [];
    const steps = Math.round((window[1] - window[0]) / step);
    for (let i = 0; i <= steps; i += 1) {
      const value = sample(analyticDegrees + window[0] + i * step, phi);
      if (value !== null) values.push(value);
    }
    return values.length === 0 ? null : medianOf(values);
  };

  const sectors: { sector: number; edgeDegrees: number }[] = [];
  let toleranceDegrees: number | null = null;
  for (let sector = 0; sector < rule.AZIMUTH_SECTORS; sector += 1) {
    const phi = (sector + 0.5) * sectorDegrees;
    const disc = levelOver(rule.EDGE_DISC_WINDOW_DEGREES, phi);
    const outside = levelOver(rule.EDGE_OUTSIDE_WINDOW_DEGREES, phi);
    if (disc === null || outside === null || disc === outside) continue;
    const middle = (disc + outside) / 2;
    const from = analyticDegrees - rule.EDGE_SEARCH_DEGREES;
    const steps = Math.round((2 * rule.EDGE_SEARCH_DEGREES) / step);
    let edge: number | null = null;
    let previous = sample(from, phi);
    for (let i = 1; i <= steps && edge === null; i += 1) {
      const current = sample(from + i * step, phi);
      if (previous !== null && current !== null && previous !== current) {
        const before = previous - middle;
        const after = current - middle;
        if (before === 0 || before * after < 0) {
          edge = from + (i - 1 + before / (before - after)) * step;
        }
      }
      previous = current;
    }
    if (edge === null) continue;
    const here = pointAt(edge, phi);
    const beyond = pointAt(edge + step, phi);
    if (here === null || beyond === null) continue;
    const pxPerDegree =
      Math.hypot(beyond[0] - here[0], beyond[1] - here[1]) / step;
    const tolerance = rule.EDGE_TOLERANCE_PX / pxPerDegree;
    toleranceDegrees =
      toleranceDegrees === null
        ? tolerance
        : Math.min(toleranceDegrees, tolerance);
    sectors.push({ sector, edgeDegrees: edge });
  }

  if (sectors.length < rule.MIN_EDGE_SECTORS) {
    return {
      analyticDegrees,
      edgeDegrees: null,
      toleranceDegrees: null,
      sectors,
    };
  }
  return {
    analyticDegrees,
    edgeDegrees:
      sectors.reduce((sum, entry) => sum + entry.edgeDegrees, 0) /
      sectors.length,
    toleranceDegrees,
    sectors,
  };
}

/** The unmasked pixels of a captured pose whose theta is at least `minAngleDegrees`, as pixel indexes. */
export function windowPixelsBeyond(input: {
  readonly pose: CapturedPose;
  readonly minAngleDegrees: number;
  readonly rule?: SunCloseRule;
}): Uint32Array {
  const rule = input.rule ?? SUN_CLOSE_RULE;
  const { pose, minAngleDegrees } = input;
  const { width, height } = SUN_CLOSE_VIEW;
  const axes = sunAxes(pose);
  const masks = masksOf(pose, rule);
  const kept: number[] = [];
  for (let row = 0; row < height; row += 1) {
    for (let column = 0; column < width; column += 1) {
      const ray = rayDirection(pose, [column + 0.5, row + 0.5]);
      if (isMasked(masks, ray)) continue;
      if (angleBetweenDegrees(ray, axes.toSun) >= minAngleDegrees) {
        kept.push(row * width + column);
      }
    }
  }
  return Uint32Array.from(kept);
}

/**
 * E7: one frame's per-channel median over the pixels given (for a glare pose
 * `windowPixelsBeyond` the analytic ring-4 angle plus
 * `BACKGROUND_MARGIN_DEGREES`).
 */
export function windowMedian(input: {
  readonly image: CaptureImage;
  readonly pixels: Uint32Array;
}): Rgb {
  requireWindow(input.image);
  if (input.pixels.length === 0) {
    throw new Error("E7 needs at least one unmasked pixel beyond ring 4");
  }
  return channelMedians(input.image, input.pixels, 0, input.pixels.length);
}

/** E5's result. */
export interface Background {
  /** B per channel. */
  readonly level: Rgb;
  /** SE_B per channel. */
  readonly se: Rgb;
  /** The kept bins beyond the cut. */
  readonly bins: number;
}

/**
 * E5 from a pose's own bins: per channel the median of the bin means M whose
 * bin lies beyond `cutDegrees` (the bin's lower edge is at least the cut), and
 * the E4 SE of the bin whose M is that median (for an even count the larger SE
 * of the two middle bins). Null when no kept bin lies beyond the cut: the pose
 * then takes its background from another pose.
 */
export function backgroundOfBins(input: {
  readonly profile: PoseProfile;
  readonly cutDegrees: number;
  readonly rule?: SunCloseRule;
}): Background | null {
  const rule = input.rule ?? SUN_CLOSE_RULE;
  const beyond = input.profile.bins.filter(
    (bin) => bin.bin * rule.ANGLE_BIN_DEGREES >= input.cutDegrees,
  );
  if (beyond.length === 0) return null;
  const channel = (c: 0 | 1 | 2): { level: number; se: number } => {
    const sorted = beyond
      .map((bin) => bin.statistics[c])
      .sort((a, b) => a.mean - b.mean || a.se - b.se);
    const lower = sorted[(sorted.length - 1) >> 1];
    const upper = sorted[sorted.length >> 1];
    if (lower === undefined || upper === undefined) {
      throw new Error("a background needs a bin");
    }
    return {
      level: (lower.mean + upper.mean) / 2,
      se: Math.max(lower.se, upper.se),
    };
  };
  const values = CHANNELS.map(channel);
  return {
    level: [
      values[0]?.level ?? NaN,
      values[1]?.level ?? NaN,
      values[2]?.level ?? NaN,
    ],
    se: [values[0]?.se ?? NaN, values[1]?.se ?? NaN, values[2]?.se ?? NaN],
    bins: beyond.length,
  };
}

/** A pose of the capture table: what the probe is told. */
export interface TablePose {
  /** The eye's distance from the sun's centre in sun radii. */
  readonly eyeRadii: number;
  /** The angle between the view axis and the eye-to-sun line. */
  readonly offAxisDegrees: number;
  /** Where the sun is displaced to in the window: 0 is +x, 90 up, 135 the upper left. */
  readonly displacementAzimuthDegrees: number;
}

/**
 * The geometry a table pose fixes: the sun's place in the window and the
 * roll about the view axis, in a frame whose axes are the camera's and whose
 * unit is the sun radius. The planet and the station are not known before a
 * run, so this geometry carries no mask.
 */
export function tablePoseGeometry(pose: TablePose): PoseGeometry {
  const offAxis = pose.offAxisDegrees * RADIANS_PER_DEGREE;
  const azimuth = pose.displacementAzimuthDegrees * RADIANS_PER_DEGREE;
  const across = Math.sin(offAxis) * pose.eyeRadii;
  return {
    eye: [0, 0, 0],
    sun: [
      across * Math.cos(azimuth),
      across * Math.sin(azimuth),
      Math.cos(offAxis) * pose.eyeRadii,
    ],
    right: [1, 0, 0],
    up: [0, 1, 0],
    forward: [0, 0, 1],
  };
}

/** The kept bins of one region of a pose's window. */
export interface CoverageRegion {
  /** The region holds the bins whose lower edge is at least this angle. */
  readonly fromDegrees: number;
  /** ...and below this one; null for the background, which has no outer limit. */
  readonly toDegrees: number | null;
  /** The kept bins of the region, each with its counted sectors. */
  readonly bins: readonly { readonly bin: number; readonly sectors: number }[];
  /** The distinct sectors counted in those bins. */
  readonly sectors: number;
}

/** What a pose's window holds of the corona: per band (ring j to ring j + 1) and beyond ring 4. */
export interface PoseCoverage {
  /** The analytic mean ring angles of rings 0 to 4. */
  readonly ringAnglesDegrees: readonly number[];
  /** Bands 0 to 3: band j runs from ring j to ring j + 1. */
  readonly bands: readonly CoverageRegion[];
  /** Beyond ring 4 plus `BACKGROUND_MARGIN_DEGREES`. */
  readonly background: CoverageRegion;
}

/**
 * The coverage of a pose from E1 to E3 alone: the kept bins and counted
 * sectors of every band and of the background. A table pose (before a run)
 * is read without masks; a captured pose (`pose`: a parsed POSE line) with
 * E1's planet and station masks. A cut at an angle reads a bin's lower edge
 * (E2).
 */
export function poseCoverage(
  input: (TablePose | { readonly pose: CapturedPose }) & {
    readonly coronaFlare: number;
    readonly coronaHues: number;
    readonly rule?: SunCloseRule;
  },
): PoseCoverage {
  const rule = input.rule ?? SUN_CLOSE_RULE;
  const eyeRadii = "pose" in input ? input.pose.eyeRadii : input.eyeRadii;
  const cells =
    "pose" in input
      ? poseCells(input.pose, rule)
      : cellsOfView({ geometry: tablePoseGeometry(input), masks: [] }, rule);
  const ringAnglesDegrees = meanRingRadii(input).map((radius) =>
    ringAngleDegrees(eyeRadii, radius),
  );
  const region = (
    fromDegrees: number,
    toDegrees: number | null,
  ): CoverageRegion => {
    const bins = cells.bins.filter((bin) => {
      const edge = bin.bin * rule.ANGLE_BIN_DEGREES;
      return edge >= fromDegrees && (toDegrees === null || edge < toDegrees);
    });
    const sectors = new Set(
      bins.flatMap((bin) =>
        bin.cells.map((index) => cells.cells[index]?.sector ?? -1),
      ),
    );
    return {
      fromDegrees,
      toDegrees,
      bins: bins.map((bin) => ({ bin: bin.bin, sectors: bin.cells.length })),
      sectors: sectors.size,
    };
  };
  return {
    ringAnglesDegrees,
    bands: [0, 1, 2, 3].map((ring) =>
      region(
        ringAnglesDegrees[ring] ?? NaN,
        ringAnglesDegrees[ring + 1] ?? NaN,
      ),
    ),
    background: region(
      (ringAnglesDegrees[4] ?? NaN) + rule.BACKGROUND_MARGIN_DEGREES,
      null,
    ),
  };
}

/** Oolite's star glare at an eye distance, and whether a measured background can carry it. */
export interface StarGlare {
  /** Oolite's star-glare alpha. */
  readonly alpha: number;
  /** The glare's HDR over a black sky: alpha x the disc colour. */
  readonly hdr: Rgb;
  /** Its displayed levels without the dither mean. */
  readonly undithered: Rgb;
  /**
   * `none`: no glare. `lit`: every channel's undithered level is at least
   * `BLACK_BACKGROUND_MAX_LEVEL` + 1, so the background B reads at least 2,
   * clear of the black branch. `stop`: a glare above 0 that could read black
   * or sit at the discontinuity at B = 1 on some channel.
   */
  readonly verdict: "none" | "lit" | "stop";
}

/**
 * Oolite's star glare for an eye `eyeRadii` sun radii from the sun's centre
 * (`OOSunEntity.m:584-605`, `:669-675`): the altitude is eyeRadii - 1 sun
 * radii, the corona 16 x max(corona_flare, 0.01), and the alpha
 * 0.005 x (1 - altitude / corona)^2 while 0 <= altitude < corona, else 0. The
 * disc colour is Oolite's (`sunDiscColour` of the system's `sun_color`).
 */
export function starGlareCheck(
  input: {
    readonly eyeRadii: number;
    readonly coronaFlare: number;
    readonly discColour: Rgb;
  },
  rule: SunCloseRule = SUN_CLOSE_RULE,
): StarGlare {
  const altitude = input.eyeRadii - 1;
  const corona = 16 * Math.max(input.coronaFlare, 0.01);
  const alpha =
    altitude >= 0 && altitude < corona
      ? 0.005 * (1 - altitude / corona) ** 2
      : 0;
  const hdr: Rgb = [
    alpha * input.discColour[0],
    alpha * input.discColour[1],
    alpha * input.discColour[2],
  ];
  const undithered = ooliteLevelOfHdr(hdr);
  const margin = rule.BLACK_BACKGROUND_MAX_LEVEL + 1;
  const verdict =
    alpha === 0
      ? "none"
      : undithered.every((level) => level >= margin)
        ? "lit"
        : "stop";
  return { alpha, hdr, undithered, verdict };
}

/** One E8 ray of a cell: where it leaves the eye and where it meets the window. */
export interface E8Ray {
  /** The unit direction from the eye, in the pose's Oolite world axes. */
  readonly direction: Vec3;
  /** The window position [x, y] of E1's projection. */
  readonly pixel: WindowPoint;
}

/** A cell of the fixture's cell list: its bin and sector come first. */
export type CellEntry = readonly [
  bin: number,
  sector: number,
  ...rest: number[],
];

/** The azimuth steps E8 casts across one sector; the step must divide the sector. */
function e8AzimuthSteps(rule: SunCloseRule): number {
  const steps = 360 / rule.AZIMUTH_SECTORS / rule.WEGOLITE_AZIMUTH_STEP_DEGREES;
  if (Math.abs(steps - Math.round(steps)) > 1e-9 || steps < 1) {
    throw new Error(
      "WEGOLITE_AZIMUTH_STEP_DEGREES must divide the azimuth sector",
    );
  }
  return Math.round(steps);
}

/**
 * E8's sample set of one cell: the fixed sub-grid of rays, radially
 * `WEGOLITE_RADIAL_SAMPLES` at the bin's start plus (k + 0.5) x
 * `ANGLE_BIN_DEGREES` / `WEGOLITE_RADIAL_SAMPLES`, in azimuth one per
 * `WEGOLITE_AZIMUTH_STEP_DEGREES` at the sector's start plus (m + 0.5) x the
 * step. A ray whose window position falls outside the window or inside an E1
 * mask is dropped, so both sides read the same on-screen, unmasked part of
 * the cell. The rays come radial position by radial position, each in
 * ascending azimuth.
 */
export function e8CellRays(
  pose: CapturedPose,
  bin: number,
  sector: number,
  rule: SunCloseRule = SUN_CLOSE_RULE,
): E8Ray[] {
  const axes = sunAxes(pose);
  const masks = masksOf(pose, rule);
  const azimuthSteps = e8AzimuthSteps(rule);
  const sectorStart = (sector * 360) / rule.AZIMUTH_SECTORS;
  const binStart = bin * rule.ANGLE_BIN_DEGREES;
  const rays: E8Ray[] = [];
  for (let k = 0; k < rule.WEGOLITE_RADIAL_SAMPLES; k += 1) {
    const theta =
      binStart +
      ((k + 0.5) * rule.ANGLE_BIN_DEGREES) / rule.WEGOLITE_RADIAL_SAMPLES;
    for (let m = 0; m < azimuthSteps; m += 1) {
      const phi = sectorStart + (m + 0.5) * rule.WEGOLITE_AZIMUTH_STEP_DEGREES;
      const direction = directionFromAxes(axes, theta, phi);
      if (isMasked(masks, direction)) continue;
      const pixel = windowPointOfDirection(pose, direction);
      if (
        pixel === null ||
        pixel[0] < 0 ||
        pixel[0] >= SUN_CLOSE_VIEW.width ||
        pixel[1] < 0 ||
        pixel[1] >= SUN_CLOSE_VIEW.height
      ) {
        continue;
      }
      rays.push({ direction, pixel });
    }
  }
  return rays;
}

/**
 * E8's dropped bins: the bins with at least one counted cell (of the cell
 * list given) that keeps no ray, ascending. Such a bin leaves T2 and T7 on
 * both sides even when its other counted cells keep rays, because the fixture
 * keeps the per-session statistics per bin only.
 */
export function e8DroppedBins(
  pose: CapturedPose,
  cells: readonly CellEntry[],
  rule: SunCloseRule = SUN_CLOSE_RULE,
): number[] {
  const dropped = new Set<number>();
  for (const [bin, sector] of cells) {
    if (dropped.has(bin)) continue;
    if (e8CellRays(pose, bin, sector, rule).length === 0) dropped.add(bin);
  }
  return [...dropped].sort((a, b) => a - b);
}

/**
 * E8's Lagrange weights: the value at `k` of the polynomial through values
 * given at `nodes` is the sum of weight i x value i. Only the k fit reads the
 * interpolant; every verdict comes from the exact second pass.
 */
export function kNodeWeights(k: number, nodes: readonly number[]): number[] {
  return nodes.map((node, i) =>
    nodes.reduce(
      (weight, other, j) =>
        i === j ? weight : (weight * (k - other)) / (node - other),
      1,
    ),
  );
}

const GOLDEN_RATIO = (1 + Math.sqrt(5)) / 2;

/**
 * T2's minimiser of one scale k over `K_SEARCH`: a scan of the objective at
 * k_i = K_SEARCH[0] + i x `K_SCAN_STEP`, then a golden-section search on
 * [k_i - `K_SCAN_STEP`, k_i + `K_SCAN_STEP`] (cut to the span) for every local
 * minimum of the scan (a k_i whose value is at most each existing
 * neighbour's), until the bracket is narrower than `K_FIT_TOLERANCE`; a tie
 * keeps the lower-k interval. The fit is the refined k with the lowest
 * objective; a tie keeps the lower k.
 */
export function fitScale(
  objective: (k: number) => number,
  rule: SunCloseRule = SUN_CLOSE_RULE,
): number {
  const [low, high] = rule.K_SEARCH;
  const steps = Math.round((high - low) / rule.K_SCAN_STEP);
  const grid = Array.from({ length: steps + 1 }, (_, i) =>
    Math.min(high, low + i * rule.K_SCAN_STEP),
  );
  const values = grid.map(objective);
  let best: { k: number; value: number } | null = null;
  grid.forEach((k, i) => {
    const value = values[i] ?? NaN;
    const before = values[i - 1];
    const after = values[i + 1];
    if (before !== undefined && value > before) return;
    if (after !== undefined && value > after) return;
    let a = Math.max(low, k - rule.K_SCAN_STEP);
    let b = Math.min(high, k + rule.K_SCAN_STEP);
    while (b - a >= rule.K_FIT_TOLERANCE) {
      const c = b - (b - a) / GOLDEN_RATIO;
      const d = a + (b - a) / GOLDEN_RATIO;
      if (objective(c) <= objective(d)) b = d;
      else a = c;
    }
    const refined = (a + b) / 2;
    const refinedValue = objective(refined);
    if (best === null || refinedValue < best.value) {
      best = { k: refined, value: refinedValue };
    }
  });
  if (best === null)
    throw new Error("the objective has no minimum on the scan");
  return (best as { k: number }).k;
}

/**
 * T2's bound of one bin and channel: max(`BAND_FLOOR_LEVELS` +
 * `MEDIAN_QUANTISATION_LEVELS`, sqrt(`BAND_SIGMA`^2 (SE_O^2 + s_W^2) +
 * (`BAND_POSITION_PX` x pixel angle x slope)^2)). `seOolite` is the fixture's
 * SE of the bin, `sdWegolite` the members' sample standard deviation s_W
 * (divisor S - 1), `slopeLevelsPerDegree` the prediction's slope at the bin
 * and `pixelAngleDegrees` the radial angle one pixel subtends there.
 */
export function bandBinBound(
  input: {
    readonly seOolite: number;
    readonly sdWegolite: number;
    readonly slopeLevelsPerDegree: number;
    readonly pixelAngleDegrees: number;
  },
  rule: SunCloseRule = SUN_CLOSE_RULE,
): number {
  const noise =
    rule.BAND_SIGMA ** 2 * (input.seOolite ** 2 + input.sdWegolite ** 2);
  const position =
    rule.BAND_POSITION_PX *
    input.pixelAngleDegrees *
    input.slopeLevelsPerDegree;
  return Math.max(
    rule.BAND_FLOOR_LEVELS + rule.MEDIAN_QUANTISATION_LEVELS,
    Math.sqrt(noise + position ** 2),
  );
}

/** What `artefactCandidates` reads of a pose record. */
export interface ArtefactInput {
  readonly eyeRadii: number;
  readonly coronaFlare: number;
  readonly coronaHues: number;
  /** The fixture's cell list: bin, sector, M_c (r, g, b), SE_c (r, g, b), sd_c (r, g, b). */
  readonly cells: readonly CellEntry[];
}

/** One candidate of the artefact audit: a second difference of cell means above its threshold. */
export interface ArtefactCandidate {
  /** A1 (along theta within one sector) or A2 (across sectors at one bin). */
  readonly kind: "radial" | "azimuthal";
  /** The middle cell of the triple. */
  readonly bin: number;
  readonly sector: number;
  readonly channel: 0 | 1 | 2;
  /** D = M_c(next) - 2 M_c(middle) + M_c(previous), in levels. */
  readonly secondDifference: number;
  /** max(`ARTEFACT_STEP_LEVELS`, `ARTEFACT_SIGMA` x sqrt(SE^2 + 4 SE^2 + SE^2)). */
  readonly threshold: number;
}

/**
 * The artefact audit's candidates (D-04) on a pose's cell means. A1: within
 * one sector, the second difference over three counted cells of consecutive
 * bins; a triple within `RING_GUARD_DEGREES` of an analytic mean ring angle
 * (rings 0 to 4, where the profile's slope changes by design) is skipped. A2:
 * at one bin, the second difference across three adjacent counted sectors.
 * Each is a candidate when |D| exceeds max(`ARTEFACT_STEP_LEVELS`,
 * `ARTEFACT_SIGMA` x sqrt(SE_c(next)^2 + 4 SE_c(middle)^2 + SE_c(previous)^2)).
 * A candidate is looked at in its shots before it counts as an artefact (A3).
 */
export function artefactCandidates(
  pose: ArtefactInput,
  rule: SunCloseRule = SUN_CLOSE_RULE,
): ArtefactCandidate[] {
  const sectors = rule.AZIMUTH_SECTORS;
  const byKey = new Map<number, CellEntry>();
  for (const cell of pose.cells) byKey.set(cell[0] * sectors + cell[1], cell);
  const rings = meanRingRadii(pose).map((radius) =>
    ringAngleDegrees(pose.eyeRadii, radius),
  );
  const nearRing = (bin: number): boolean => {
    const from = (bin - 1) * rule.ANGLE_BIN_DEGREES - rule.RING_GUARD_DEGREES;
    const to = (bin + 2) * rule.ANGLE_BIN_DEGREES + rule.RING_GUARD_DEGREES;
    return rings.some((angle) => angle >= from && angle <= to);
  };
  const candidates: ArtefactCandidate[] = [];
  const test = (
    kind: "radial" | "azimuthal",
    middle: CellEntry,
    previous: CellEntry | undefined,
    next: CellEntry | undefined,
  ): void => {
    if (previous === undefined || next === undefined) return;
    for (const channel of [0, 1, 2] as const) {
      const mean = (cell: CellEntry): number => cell[2 + channel] ?? NaN;
      const se = (cell: CellEntry): number => cell[5 + channel] ?? NaN;
      const secondDifference = mean(next) - 2 * mean(middle) + mean(previous);
      const threshold = Math.max(
        rule.ARTEFACT_STEP_LEVELS,
        rule.ARTEFACT_SIGMA *
          Math.sqrt(se(next) ** 2 + 4 * se(middle) ** 2 + se(previous) ** 2),
      );
      if (Math.abs(secondDifference) > threshold) {
        candidates.push({
          kind,
          bin: middle[0],
          sector: middle[1],
          channel,
          secondDifference,
          threshold,
        });
      }
    }
  };
  for (const cell of pose.cells) {
    const [bin, sector] = cell;
    if (!nearRing(bin)) {
      test(
        "radial",
        cell,
        byKey.get((bin - 1) * sectors + sector),
        byKey.get((bin + 1) * sectors + sector),
      );
    }
    test(
      "azimuthal",
      cell,
      byKey.get(bin * sectors + ((sector + sectors - 1) % sectors)),
      byKey.get(bin * sectors + ((sector + 1) % sectors)),
    );
  }
  return candidates;
}

/**
 * The seed of ensemble member m (1 to S), rule T2: MurmurHash3's 32-bit
 * finaliser of m (`MEMBER_SEED_HASH` "murmur3-fmix32"). The integers 1 to S
 * are not used as seeds: RANROT's first draws from a small seed are almost
 * zero and nearly linear in it.
 */
export function ensembleMemberSeed(m: number): number {
  let h = m;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** T7's result for one pose-channel. */
export interface AmplitudeVerdict {
  readonly verdict: "pass" | "fail" | "reported" | "no-bins";
  /** Q = sqrt(sum sd_W^2 / sum sd_O^2); null with no bins or when S_O is 0. */
  readonly q: number | null;
  /** S_O = sqrt(mean sd_O^2); null with no bins. */
  readonly sOolite: number | null;
  /** S_W = sqrt(mean sd_W^2); null with no bins. */
  readonly sWegolite: number | null;
}

/**
 * T7's verdict over one pose-channel's T2 bins (after T5's second stage):
 * `sdOolite` and `sdWegolite` hold sd_O and sd_W per bin, `gated` says whether
 * the pose-channel is in the fixture's `amplitudeGate` list. A listed
 * pose-channel whose S_O is at least `AMPLITUDE_MIN_LEVELS` fails when Q lies
 * outside [1 / `AMPLITUDE_RATIO_LIMIT`, `AMPLITUDE_RATIO_LIMIT`]; a listed one
 * whose S_O fell below that, and any unlisted one, fails when S_W is at least
 * 2 x `AMPLITUDE_MIN_LEVELS`; no bins gives `no-bins`. With `reportOnly` (a
 * shimmer that never wraps) every branch with bins returns `reported`.
 */
export function amplitudeVerdict(
  input: {
    readonly sdOolite: readonly number[];
    readonly sdWegolite: readonly number[];
    readonly gated: boolean;
    readonly reportOnly: boolean;
  },
  rule: SunCloseRule = SUN_CLOSE_RULE,
): AmplitudeVerdict {
  const n = input.sdOolite.length;
  if (n !== input.sdWegolite.length) {
    throw new Error("T7 needs sd_O and sd_W over the same bins");
  }
  if (n === 0) {
    return { verdict: "no-bins", q: null, sOolite: null, sWegolite: null };
  }
  const squares = (values: readonly number[]): number =>
    values.reduce((sum, value) => sum + value * value, 0);
  const sumOolite = squares(input.sdOolite);
  const sumWegolite = squares(input.sdWegolite);
  const sOolite = Math.sqrt(sumOolite / n);
  const sWegolite = Math.sqrt(sumWegolite / n);
  const q = sumOolite > 0 ? Math.sqrt(sumWegolite / sumOolite) : null;
  const numbers = { q, sOolite, sWegolite };
  if (input.reportOnly) return { verdict: "reported", ...numbers };
  if (input.gated && sOolite >= rule.AMPLITUDE_MIN_LEVELS && q !== null) {
    const inBand =
      q >= 1 / rule.AMPLITUDE_RATIO_LIMIT && q <= rule.AMPLITUDE_RATIO_LIMIT;
    return { verdict: inBand ? "pass" : "fail", ...numbers };
  }
  return {
    verdict: sWegolite >= 2 * rule.AMPLITUDE_MIN_LEVELS ? "fail" : "pass",
    ...numbers,
  };
}

/**
 * T2's background model, the one T2, T4 and the later plans call: the HDR of
 * a measured background B. Per channel, a B at or below
 * `BLACK_BACKGROUND_MAX_LEVEL` is black and gets HDR exactly 0; every other
 * channel takes the target B - `DITHER_MEAN_LEVELS` (B is a measured level and
 * carries Oolite's dither), the black channels' targets are 0, the HDR is
 * `ooliteHdrForLevel` of those targets, and the black channels are then set
 * to exactly 0.
 */
export function backgroundHdr(
  background: Rgb,
  rule: SunCloseRule = SUN_CLOSE_RULE,
): Rgb {
  const black = background.map(
    (level) => level <= rule.BLACK_BACKGROUND_MAX_LEVEL,
  );
  if (black.every(Boolean)) return [0, 0, 0];
  const target = (c: 0 | 1 | 2): number =>
    black[c] === true ? 0 : background[c] - DITHER_MEAN_LEVELS;
  const hdr = ooliteHdrForLevel([target(0), target(1), target(2)]);
  return [
    black[0] === true ? 0 : hdr[0],
    black[1] === true ? 0 : hdr[1],
    black[2] === true ? 0 : hdr[2],
  ];
}
