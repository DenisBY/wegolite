// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Reads close-range sun capture runs (Phase 28 plan 01) into the numbers of
 * `tests/fixtures/oolite-reference/sun-close.json`.
 *
 *   npx tsx tools/oolite-reference/sun-close/read-captures.ts [--audit <file>] <run dir>[,<run dir>...] [<pose name>...]
 *
 * A run directory is what `run-remote.sh --out` wrote for one session of the
 * probe `wegolite-sun-close`: `wrapper.txt`, `session.txt`, `logs/Latest.log`
 * and `screenshots/`. The sessions of every system go into one comma-separated
 * list; with no pose name every pose the first session of a system logged is
 * read. The JSON goes to stdout; nothing is written elsewhere, and no shot,
 * log or script enters the repository (they are CC BY-NC-SA Oolite output).
 *
 * The checks that fail a run rather than a test later: a log or report that
 * crosses 00:00 UTC, a `SETUP` line whose `nebulaMultiplier` is not the text
 * `0`, an `ERROR` line of the probe, a bloom check that does not show bloom
 * going off, a pose without its `POSE-END` line or with fewer than 12 counted
 * frames, a session whose game clock ran below 0.98 or above 1.02 of the
 * wall clock during a hold, and a session whose pose geometry differs from the
 * other session's (the two are then not one pose and are not merged).
 *
 * The artefact audit (D-04): every band pose gets an `artefactAudit` entry
 * with its candidates (`artefactCandidates`: A1 and A2). A pose with a
 * candidate needs a verdict from someone who looked at its shots (A3):
 * `--audit <file>` names a JSON file with an `artefactAudit` list of
 * `{ pose, verdict, note }` entries (the committed fixture is such a file),
 * and the run fails, listing the candidates, when a pose with a candidate
 * has none. The same pass writes each band pose's `e8DroppedBinCount` and the
 * binding `amplitudeGate` list of rule T7, from the Oolite numbers alone.
 *
 * Pose kinds, by name: `<system>-glare-<nnn>` is a star-glare pose and
 * `<system>-away-<nnn>` or `<pose>-bg` a background pose, both read by E7 (the
 * window median); every other pose is a band pose, read by E2 to E6.
 */

import { readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";

import { z } from "zod";

import {
  decodeColourPng,
  decodeGreyscalePng,
} from "../../oolite-ingest/convert/textures.js";
import {
  artefactCandidates,
  backgroundOfBins,
  colourStatistics,
  discEdge,
  e8DroppedBins,
  frameProfile,
  meanRingRadii,
  parsePoseLine,
  poseCells,
  poseProfile,
  ringAngleDegrees,
  SUN_CLOSE_RULE,
  SUN_CLOSE_VIEW,
  type CapturedPose,
  type CaptureImage,
  type ChannelStatistics,
  type FrameProfile,
  type PoseProfile,
  type Rgb,
  type SeriesStatistics,
  windowMedian,
  windowPixelsBeyond,
} from "./reading.js";

/** The counted frames a pose needs in every session. */
const MIN_FRAMES_PER_SESSION = 12;
/** A shot counts only after the POSE line's time plus this (Oolite draws the new pose within a frame). */
const SHOT_SETTLE_MS = 2000;
/** The game seconds per wall second a hold must keep. */
const GAME_RATE_RANGE = [0.98, 1.02] as const;
/** The bloom check: the patch side in pixels and the levels the bloom-on shot must read above the bloom-off shot. */
const BLOOM_PATCH_PX = 9;
const BLOOM_MIN_DROP_LEVELS = 3;
const PROBE_TAG = "[wegolite-sun-close]:";

class CaptureError extends Error {}

function fail(message: string): never {
  throw new CaptureError(message);
}

const TimeOfDay = /^(\d\d):(\d\d):(\d\d)\.(\d\d\d)$/;

/** Milliseconds since 00:00 of a `hh:mm:ss.mmm` time. */
function millisOfDay(text: string, where: string): number {
  const match = TimeOfDay.exec(text);
  if (match === null) fail(`${where}: not a hh:mm:ss.mmm time: ${text}`);
  const [hours, minutes, seconds, millis] = match.slice(1).map(Number);
  return (
    (((hours ?? 0) * 60 + (minutes ?? 0)) * 60 + (seconds ?? 0)) * 1000 +
    (millis ?? 0)
  );
}

function keyValues(text: string): Record<string, string> {
  const record: Record<string, string> = {};
  for (const token of text.split(/\s+/)) {
    const at = token.indexOf("=");
    if (at > 0) record[token.slice(0, at)] = token.slice(at + 1);
  }
  return record;
}

const NumberText = z
  .string()
  .regex(/^-?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i)
  .transform(Number);

const Wrapper = z.object({
  git_sha: z.string().min(1),
  tool_tree: z.enum(["clean", "dirty"]),
  image: z.string().min(1),
  image_id: z.string().regex(/^sha256:[0-9a-f]{64}$/),
  container_exit: z.literal("0"),
  fetch: z.literal("ok"),
});

const SessionHeader = z.object({
  oolite_version: z.string().min(1),
  appimage_sha256: z.string().regex(/^[0-9a-f]{64}$/),
  start_utc: z.string().regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/),
  end_utc: z.string().regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/),
  exit: z.literal("0"),
});

const Setup = z.object({
  session: z.string().regex(/^[a-z]+-\d+$/),
  system: z.string().min(1),
  id: z.string().regex(/^g\d+-s\d+$/),
  detailLevel: z.literal("DETAIL_LEVEL_EXTRAS"),
  sdrToneMapper: z.literal("OOSDR_TONEMAPPER_ACES"),
  fov: NumberText,
  coronaFlare: NumberText,
  coronaShimmer: NumberText,
  coronaHues: NumberText,
  sunColor: z.string().min(1),
  sunRadius: NumberText,
  bloomAtStart: z.literal("on"),
  // Compared as text, as the probe prints it: an override that did not load prints `undefined`.
  nebulaMultiplier: z.literal("0"),
  holdSeconds: NumberText,
  oolite: z.string().min(1),
});

const PoseEnd = z.object({
  serial: z
    .string()
    .regex(/^[1-9]\d*$/)
    .transform(Number),
  held: NumberText,
  clock: NumberText,
  frames: z.string().regex(/^\d+$/).transform(Number),
  maxDelta: NumberText,
});

const Orient = z.object({
  name: z.string().min(1),
  offAxis: NumberText,
  azimuth: NumberText,
  fit: NumberText,
});

interface ProbeLine {
  readonly millis: number;
  readonly text: string;
}

interface Shot {
  readonly name: string;
  readonly millis: number;
  readonly file: string;
}

interface Run {
  readonly directory: string;
  readonly wrapper: z.infer<typeof Wrapper>;
  readonly header: z.infer<typeof SessionHeader>;
  readonly setup: z.infer<typeof Setup>;
  readonly probeVersion: string;
  readonly renderer: string;
  readonly lines: readonly ProbeLine[];
  readonly shots: readonly Shot[];
  readonly bloomCheck: { readonly on: Rgb; readonly off: Rgb };
}

function readText(directory: string, name: string): string {
  try {
    return readFileSync(join(directory, name), "utf8");
  } catch {
    return fail(`${directory}: cannot read ${name}`);
  }
}

function parseWith<T>(schema: z.ZodType<T>, value: unknown, where: string): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) fail(`${where}: ${parsed.error.message}`);
  return parsed.data;
}

/** PNG header bytes 24 and 25: the bit depth and the colour type. */
function decodeShot(bytes: Uint8Array, file: string): CaptureImage {
  // ImageMagick writes a shot whose pixels are all grey as an 8-bit greyscale PNG.
  if (bytes[24] === 8 && bytes[25] === 0) {
    const grey = decodeGreyscalePng(bytes, file);
    const data = new Uint8Array(grey.width * grey.height * 4);
    grey.data.forEach((level, pixel) => {
      data.fill(level, pixel * 4, pixel * 4 + 3);
      data[pixel * 4 + 3] = 255;
    });
    return { width: grey.width, height: grey.height, data };
  }
  return decodeColourPng(bytes, file);
}

function readImage(directory: string, file: string): CaptureImage {
  const path = join(directory, "screenshots", file);
  const image = decodeShot(readFileSync(path), file);
  if (
    image.width !== SUN_CLOSE_VIEW.width ||
    image.height !== SUN_CLOSE_VIEW.height
  ) {
    fail(
      `${path}: ${String(image.width)} x ${String(image.height)} is not the window`,
    );
  }
  return image;
}

function requireAscending(times: readonly number[], where: string): void {
  times.forEach((time, index) => {
    const before = times[index - 1];
    if (before !== undefined && time < before) {
      fail(
        `${where}: the times cross 00:00 UTC or run backwards; rerun the session`,
      );
    }
  });
}

/** The mean level per channel of the bloom patch at the window's centre. */
function centrePatch(image: CaptureImage): Rgb {
  const half = (BLOOM_PATCH_PX - 1) / 2;
  const sum = [0, 0, 0];
  for (let dy = -half; dy <= half; dy += 1) {
    for (let dx = -half; dx <= half; dx += 1) {
      const at =
        ((image.height / 2 + dy) * image.width + image.width / 2 + dx) * 4;
      sum[0] = (sum[0] ?? 0) + (image.data[at] ?? 0);
      sum[1] = (sum[1] ?? 0) + (image.data[at + 1] ?? 0);
      sum[2] = (sum[2] ?? 0) + (image.data[at + 2] ?? 0);
    }
  }
  const n = BLOOM_PATCH_PX * BLOOM_PATCH_PX;
  return [(sum[0] ?? 0) / n, (sum[1] ?? 0) / n, (sum[2] ?? 0) / n];
}

function readRun(directory: string): Run {
  const wrapper = parseWith(
    Wrapper,
    Object.fromEntries(
      readText(directory, "wrapper.txt")
        .split("\n")
        .filter((line) => line.includes("="))
        .map((line) => [
          line.slice(0, line.indexOf("=")),
          line.slice(line.indexOf("=") + 1),
        ]),
    ),
    `${directory}/wrapper.txt`,
  );

  const sessionLines = readText(directory, "session.txt").split("\n");
  const header = parseWith(
    SessionHeader,
    Object.fromEntries(
      sessionLines
        .filter((line) => /^[a-z0-9_]+=/.test(line))
        .map((line) => [
          line.slice(0, line.indexOf("=")),
          line.slice(line.indexOf("=") + 1),
        ]),
    ),
    `${directory}/session.txt`,
  );
  if (header.start_utc.slice(0, 10) !== header.end_utc.slice(0, 10)) {
    fail(`${directory}: the session crosses 00:00 UTC; rerun it`);
  }

  const files = readdirSync(join(directory, "screenshots"));
  const shots: Shot[] = [];
  for (const line of sessionLines) {
    const match = /^step \d+: shot (\S+) ok \d+ bytes at=(\S+)$/.exec(line);
    if (match === null) {
      if (/^step \d+: shot /.test(line)) {
        fail(
          `${directory}/session.txt: a shot line without its at= time: ${line}`,
        );
      }
      continue;
    }
    const name = match[1] ?? "";
    const file = files.find((candidate) =>
      new RegExp(`^\\d+-${name}\\.png$`).test(candidate),
    );
    if (file === undefined)
      fail(`${directory}: no screenshot for shot ${name}`);
    shots.push({
      name,
      millis: millisOfDay(match[2] ?? "", `${directory}/session.txt`),
      file,
    });
  }
  requireAscending(
    shots.map((shot) => shot.millis),
    `${directory}/session.txt`,
  );

  const log = readText(directory, "logs/Latest.log").split("\n");
  const lines: ProbeLine[] = [];
  for (const line of log) {
    const at = line.indexOf(PROBE_TAG);
    if (at < 0) continue;
    lines.push({
      millis: millisOfDay(
        line.slice(0, at).trim(),
        `${directory}/logs/Latest.log`,
      ),
      text: line.slice(at + PROBE_TAG.length).trim(),
    });
  }
  requireAscending(
    lines.map((line) => line.millis),
    `${directory}/logs/Latest.log`,
  );
  const error = lines.find((line) => line.text.startsWith("ERROR"));
  if (error !== undefined) fail(`${directory}: the probe logged ${error.text}`);

  const setupLine = lines.find((line) => line.text.startsWith("SETUP "));
  if (setupLine === undefined) fail(`${directory}: no SETUP line`);
  const setup = parseWith(
    Setup,
    keyValues(setupLine.text),
    `${directory} SETUP`,
  );
  if (Math.abs(setup.fov - SUN_CLOSE_RULE.FOV_VALUE_DEGREES) > 1e-4) {
    fail(`${directory}: fovValue ${String(setup.fov)} is not the rule's`);
  }

  const probeVersion = /^\s+wegolite-sun-close (\S+)$/m.exec(
    log.join("\n"),
  )?.[1];
  if (probeVersion === undefined)
    fail(`${directory}: the log lists no probe version`);
  const renderer = /Renderer: "([^"]+)"/.exec(log.join("\n"))?.[1];
  if (renderer === undefined) fail(`${directory}: the log names no renderer`);

  // Bloom: on as launched (Universe.m:471), off after the one F9 the steps
  // file presses during BLOOM-CHECK; the script API exposes no bloom state,
  // so the two shots around the key press are the check (README "Settings
  // recorded with the numbers", Phase 22.3: the centre of the 40-radii disc).
  const check = lines.find((line) => line.text.startsWith("BLOOM-CHECK "));
  const firstPose = lines.find((line) => line.text.startsWith("POSE "));
  const on = shots.find((shot) => shot.name === "bloom-on");
  const off = shots.find((shot) => shot.name === "bloom-off");
  if (
    check === undefined ||
    firstPose === undefined ||
    on === undefined ||
    off === undefined
  ) {
    fail(`${directory}: no bloom check (BLOOM-CHECK, bloom-on, bloom-off)`);
  }
  if (!(
    check.millis + SHOT_SETTLE_MS < on.millis &&
    on.millis < off.millis &&
    off.millis < firstPose.millis
  )) {
    fail(`${directory}: the bloom shots fall outside the bloom check's hold`);
  }
  const bloomCheck = {
    on: centrePatch(readImage(directory, on.file)),
    off: centrePatch(readImage(directory, off.file)),
  };
  if (
    !bloomCheck.on.some(
      (level, c) => level - (bloomCheck.off[c] ?? 0) >= BLOOM_MIN_DROP_LEVELS,
    )
  ) {
    fail(
      `${directory}: bloom did not go off (centre patch ${bloomCheck.on.join(", ")} before F9, ${bloomCheck.off.join(", ")} after)`,
    );
  }

  return {
    directory,
    wrapper,
    header,
    setup,
    probeVersion,
    renderer,
    lines,
    shots,
    bloomCheck,
  };
}

interface SessionPose {
  readonly run: Run;
  readonly pose: CapturedPose;
  readonly offAxisDegrees: number;
  readonly displacementAzimuthDegrees: number;
  readonly frames: readonly CaptureImage[];
  readonly rejectedShots: number;
  readonly gameRate: number;
  readonly meanFrameSeconds: number;
  readonly maxFrameGameSeconds: number;
  readonly frameGameSeconds: readonly number[];
}

function readSessionPose(run: Run, name: string): SessionPose {
  const where = `${run.directory} ${name}`;
  const start = run.lines.find(
    (line) =>
      line.text.startsWith("POSE ") && line.text.includes(` name=${name} `),
  );
  if (start === undefined) fail(`${where}: no POSE line`);
  const pose = parsePoseLine(start.text);
  const endLine = run.lines.find((line) =>
    line.text.startsWith(`POSE-END serial=${String(pose.serial)} `),
  );
  if (endLine === undefined) fail(`${where}: no POSE-END line`);
  const end = parseWith(PoseEnd, keyValues(endLine.text), `${where} POSE-END`);
  const orientLine = run.lines.find((line) =>
    line.text.startsWith(`ORIENT serial=${String(pose.serial)} `),
  );
  if (orientLine === undefined) fail(`${where}: no ORIENT line`);
  const orient = parseWith(
    Orient,
    keyValues(orientLine.text),
    `${where} ORIENT`,
  );
  // 2 is a perfect fit of the placed forward and up vectors to the ones asked for.
  if (orient.name !== name || orient.fit < 2 - 1e-6) {
    fail(`${where}: the probe did not reach the orientation it was told`);
  }

  const wallSeconds = (endLine.millis - start.millis) / 1000;
  const gameRate = (end.clock - pose.clock) / wallSeconds;
  if (!(gameRate >= GAME_RATE_RANGE[0] && gameRate <= GAME_RATE_RANGE[1])) {
    fail(
      `${where}: gameRate ${String(gameRate)} is outside [${GAME_RATE_RANGE.join(", ")}]; rerun the session`,
    );
  }

  const shots = run.shots.filter((shot) =>
    new RegExp(`^${name}-\\d\\d$`).test(shot.name),
  );
  const counted = shots.filter(
    (shot) =>
      shot.millis > start.millis + SHOT_SETTLE_MS &&
      shot.millis < endLine.millis,
  );
  if (counted.length < MIN_FRAMES_PER_SESSION) {
    fail(
      `${where}: ${String(counted.length)} counted frames of ${String(shots.length)} shots, fewer than ${String(MIN_FRAMES_PER_SESSION)}`,
    );
  }
  const first = counted[0]?.millis ?? 0;
  return {
    run,
    pose,
    offAxisDegrees: orient.offAxis,
    displacementAzimuthDegrees: orient.azimuth,
    frames: counted.map((shot) => readImage(run.directory, shot.file)),
    rejectedShots: shots.length - counted.length,
    gameRate,
    meanFrameSeconds: wallSeconds / (end.frames - pose.frames),
    maxFrameGameSeconds: end.maxDelta,
    frameGameSeconds: counted.map(
      (shot) => ((shot.millis - first) / 1000) * gameRate,
    ),
  };
}

function rounded(value: number, digits: number): number {
  const scale = 10 ** digits;
  return Math.round(value * scale) / scale;
}

function roundedRgb(values: readonly number[], digits: number): number[] {
  return values.map((value) => rounded(value, digits));
}

const BIN_DIGITS = 6;
const CELL_DIGITS = 4;

interface SessionRecord {
  readonly n: number;
  readonly mean: number[];
  readonly sd: number[];
  readonly rho1: number[];
}

function sessionRecords(statistics: ChannelStatistics): SessionRecord[] {
  return statistics[0].sessions.map((session, s) => ({
    n: session.n,
    mean: roundedRgb(
      statistics.map((channel) => channel.sessions[s]?.mean ?? NaN),
      BIN_DIGITS,
    ),
    sd: roundedRgb(
      statistics.map((channel) => channel.sessions[s]?.sd ?? NaN),
      BIN_DIGITS,
    ),
    rho1: roundedRgb(
      statistics.map((channel) => channel.sessions[s]?.rho1 ?? NaN),
      BIN_DIGITS,
    ),
  }));
}

/** The pose's disc edge over all counted frames: E6 per frame, the mean over the frames. */
function discEdgeRecord(sessions: readonly SessionPose[]): unknown {
  const pose = sessions[0]?.pose;
  if (pose === undefined) return null;
  const edges = sessions.flatMap((session) =>
    session.frames.map((image) => discEdge({ image, pose: session.pose })),
  );
  const measured = edges.flatMap((edge) =>
    edge.edgeDegrees === null || edge.toleranceDegrees === null
      ? []
      : [
          {
            edge: edge.edgeDegrees,
            tolerance: edge.toleranceDegrees,
            sectors: edge.sectors.length,
          },
        ],
  );
  if (measured.length === 0) return null;
  return {
    analyticDegrees: rounded(ringAngleDegrees(pose.eyeRadii, 1), BIN_DIGITS),
    measuredDegrees: rounded(
      measured.reduce((sum, entry) => sum + entry.edge, 0) / measured.length,
      BIN_DIGITS,
    ),
    toleranceDegrees: rounded(
      Math.min(...measured.map((entry) => entry.tolerance)),
      BIN_DIGITS,
    ),
    sectors: Math.min(...measured.map((entry) => entry.sectors)),
    frames: measured.length,
    framesWithoutEdge: edges.length - measured.length,
  };
}

type PoseKind = "band" | "glare" | "background";

function kindOf(name: string): PoseKind {
  if (/-glare-\d+$/.test(name)) return "glare";
  if (/-away-\d+$/.test(name) || /-bg$/.test(name)) return "background";
  return "band";
}

/** The largest difference per component two sessions of one pose may show (relative for the distance). */
const SESSION_GEOMETRY_TOLERANCE = 1e-6;

/**
 * Checks one session's pose on its own and against the first session's: the
 * eye lies `eyeRadii` sun radii from the sun, and the eye's place in sun radii
 * and the forward and up vectors equal the first session's. Two sessions that
 * differ are not one pose, so they are not merged.
 */
function requireOneGeometry(
  name: string,
  first: SessionPose,
  session: SessionPose,
): void {
  const where = `${session.run.directory} ${name}`;
  const inRadii = (entry: SessionPose): number[] =>
    entry.pose.eye.map(
      (value, axis) =>
        (value - (entry.pose.sun[axis] ?? NaN)) / entry.run.setup.sunRadius,
    );
  const radii = Math.hypot(...inRadii(session));
  if (
    Math.abs(radii / session.pose.eyeRadii - 1) > SESSION_GEOMETRY_TOLERANCE
  ) {
    fail(
      `${where}: the eye is ${String(radii)} sun radii out, not ${String(session.pose.eyeRadii)}`,
    );
  }
  const same = (a: readonly number[], b: readonly number[]): boolean =>
    a.every(
      (value, axis) =>
        Math.abs(value - (b[axis] ?? NaN)) <= SESSION_GEOMETRY_TOLERANCE,
    );
  if (
    session.pose.eyeRadii !== first.pose.eyeRadii ||
    session.run.setup.system !== first.run.setup.system ||
    session.run.setup.sunRadius !== first.run.setup.sunRadius ||
    session.run.setup.coronaFlare !== first.run.setup.coronaFlare ||
    session.run.setup.coronaHues !== first.run.setup.coronaHues ||
    session.offAxisDegrees !== first.offAxisDegrees ||
    session.displacementAzimuthDegrees !== first.displacementAzimuthDegrees ||
    !same(inRadii(session), inRadii(first)) ||
    !same(session.pose.forward, first.pose.forward) ||
    !same(session.pose.up, first.pose.up)
  ) {
    fail(
      `${where}: its geometry differs from ${first.run.directory}; rerun the session`,
    );
  }
}

interface WindowRecord {
  readonly pixels: number;
  readonly mean: number[];
  readonly se: number[];
  readonly sessions: unknown[];
}

/** E7 for a pose: per frame the window median beyond the cut, then E4 over the sessions. */
function windowRecord(
  sessions: readonly SessionPose[],
  cutDegrees: number,
): WindowRecord {
  const first = sessions[0];
  if (first === undefined) fail("no session");
  const pixels = windowPixelsBeyond({
    pose: first.pose,
    minAngleDegrees: cutDegrees,
  });
  if (pixels.length === 0) {
    fail(
      `${first.pose.name}: no unmasked pixel lies beyond ring 4 plus the margin`,
    );
  }
  const statistics = colourStatistics(
    sessions.map((session) =>
      session.frames.map((image) => windowMedian({ image, pixels })),
    ),
  );
  return {
    pixels: pixels.length,
    mean: roundedRgb(
      statistics.map((channel) => channel.mean),
      BIN_DIGITS,
    ),
    se: roundedRgb(
      statistics.map((channel) => channel.se),
      BIN_DIGITS,
    ),
    sessions: sessionRecords(statistics),
  };
}

interface BinRecord {
  readonly bin: number;
  readonly sectors: number;
  readonly mean: number[];
  readonly se: number[];
  readonly sessions: SessionRecord[];
}

interface PoseRecord {
  readonly name: string;
  readonly kind: PoseKind;
  readonly system: string;
  readonly eyeRadii: number;
  readonly coronaFlare: number;
  readonly coronaHues: number;
  readonly cells?: number[][];
  readonly bins?: BinRecord[];
  background: number[] | null;
  backgroundSe: number[] | null;
  backgroundSource: string | null;
  readonly window?: WindowRecord;
  readonly [field: string]: unknown;
}

/** The bins E8 drops, per band pose record: the fixture keeps their count, the amplitude gate reads the bins. */
const E8_DROPPED_BINS = new WeakMap<PoseRecord, readonly number[]>();

function poseRecord(
  name: string,
  sessions: readonly SessionPose[],
): PoseRecord {
  const firstSession = sessions[0];
  if (firstSession === undefined) fail(`${name}: no session`);
  for (const session of sessions) {
    requireOneGeometry(name, firstSession, session);
  }
  const { pose, run } = firstSession;
  const { setup } = run;
  const kind = kindOf(name);
  const cutDegrees =
    ringAngleDegrees(pose.eyeRadii, meanRingRadii(setup)[4]) +
    SUN_CLOSE_RULE.BACKGROUND_MARGIN_DEGREES;
  const common = {
    name,
    kind,
    system: setup.system,
    eyeRadii: pose.eyeRadii,
    offAxisDegrees: firstSession.offAxisDegrees,
    displacementAzimuthDegrees: firstSession.displacementAzimuthDegrees,
    sunRadius: setup.sunRadius,
    coronaFlare: setup.coronaFlare,
    coronaHues: setup.coronaHues,
    coronaShimmer: setup.coronaShimmer,
    pose: {
      eye: pose.eye,
      ship: pose.ship,
      sun: pose.sun,
      right: pose.right,
      up: pose.up,
      forward: pose.forward,
      viewOffset: pose.viewOffset,
      planet: pose.planet,
      planetRadius: pose.planetRadius,
      station: pose.station,
      stationRadius: pose.stationRadius,
    },
    sessions: sessions.map((session) => ({
      session: session.run.setup.session,
      frames: session.frames.length,
      rejectedShots: session.rejectedShots,
      gameRate: rounded(session.gameRate, BIN_DIGITS),
      meanFrameSeconds: rounded(session.meanFrameSeconds, BIN_DIGITS),
      maxFrameGameSeconds: rounded(session.maxFrameGameSeconds, BIN_DIGITS),
      frameGameSeconds: session.frameGameSeconds.map((seconds) =>
        rounded(seconds, 3),
      ),
    })),
    backgroundCutDegrees: rounded(cutDegrees, BIN_DIGITS),
  };

  if (kind !== "band") {
    const window = windowRecord(sessions, cutDegrees);
    // A background pose is its own background; a glare pose takes the system's away pose (E5), set by the caller.
    return {
      ...common,
      window,
      background: kind === "background" ? window.mean : null,
      backgroundSe: kind === "background" ? window.se : null,
      backgroundSource: kind === "background" ? "window" : null,
    };
  }

  const cells = poseCells(pose);
  const profiles: FrameProfile[][] = sessions.map((session) =>
    session.frames.map((image) => frameProfile({ image, cells })),
  );
  const measured = poseProfile({ cells, sessions: profiles });
  // B and SE_B are taken from the bin values as the fixture keeps them (rounded), so a reader of
  // the fixture recomputes them exactly.
  const kept = (statistics: SeriesStatistics): SeriesStatistics => ({
    ...statistics,
    mean: rounded(statistics.mean, BIN_DIGITS),
    se: rounded(statistics.se, BIN_DIGITS),
  });
  const profile: PoseProfile = {
    cells: measured.cells,
    bins: measured.bins.map((bin) => ({
      ...bin,
      statistics: [
        kept(bin.statistics[0]),
        kept(bin.statistics[1]),
        kept(bin.statistics[2]),
      ],
    })),
  };
  const background = backgroundOfBins({ profile, cutDegrees });
  // Each counted cell: bin, sector, then M_c, SE_c and sd_c per channel (r, g, b).
  const cellRecords = profile.cells.map((cell) => [
    cell.bin,
    cell.sector,
    ...roundedRgb(
      cell.statistics.map((channel) => channel.mean),
      CELL_DIGITS,
    ),
    ...roundedRgb(
      cell.statistics.map((channel) => channel.se),
      CELL_DIGITS,
    ),
    ...roundedRgb(
      cell.statistics.map((channel) => channel.sd),
      CELL_DIGITS,
    ),
  ]);
  const droppedBins = e8DroppedBins(
    pose,
    profile.cells.map((cell) => [cell.bin, cell.sector] as const),
  );
  const record: PoseRecord = {
    ...common,
    cells: cellRecords,
    bins: profile.bins.map((bin) => ({
      bin: bin.bin,
      sectors: bin.sectors,
      mean: bin.statistics.map((channel) => channel.mean),
      se: bin.statistics.map((channel) => channel.se),
      sessions: sessionRecords(bin.statistics),
    })),
    e8DroppedBinCount: droppedBins.length,
    discEdge: discEdgeRecord(sessions),
    background:
      background === null ? null : roundedRgb(background.level, BIN_DIGITS),
    backgroundSe:
      background === null ? null : roundedRgb(background.se, BIN_DIGITS),
    backgroundSource: background === null ? null : "bins",
    backgroundBins: background === null ? 0 : background.bins,
  };
  E8_DROPPED_BINS.set(record, droppedBins);
  return record;
}

/**
 * E5 for the poses that do not carry their own background: a glare pose takes
 * the window median of its system's one away pose, and a band pose with no
 * bin beyond the cut takes its `<pose>-bg` pose's.
 */
function resolveBackgrounds(poses: readonly PoseRecord[]): void {
  for (const pose of poses) {
    if (pose.background !== null) continue;
    const sources =
      pose.kind === "glare"
        ? poses.filter(
            (other) =>
              other.system === pose.system && /-away-\d+$/.test(other.name),
          )
        : poses.filter((other) => other.name === `${pose.name}-bg`);
    const source = sources[0];
    if (sources.length !== 1 || source?.window === undefined) {
      fail(`${pose.name}: no background pose to take B from`);
    }
    pose.background = source.window.mean;
    pose.backgroundSe = source.window.se;
    pose.backgroundSource = source.name;
  }
}

const CHANNEL_NAMES = ["r", "g", "b"] as const;
/** T3's pose: its T2 bins run to the window edge. */
const BEHIND_THE_EYE_POSE = "oresri-1p5R-side80";

interface GateEntry {
  readonly pose: string;
  readonly channel: (typeof CHANNEL_NAMES)[number];
  readonly sOolite: number;
  readonly bins: number;
}

/**
 * Rule T7's binding list, from the Oolite numbers alone: per band pose and
 * channel, S_O = sqrt(mean sd_O^2) over the pose's T2 bins (from the analytic
 * disc edge plus `EDGE_EXCLUSION_DEGREES` to ring 4 plus the background
 * margin; to the window edge for T3's pose), less the bins E8 drops and the
 * bins left with no counted neighbour, T5's first stage applied (M_O below
 * `SATURATED_MIN_LEVEL`). sd_O^2 pools a bin's per-session variances with
 * (n_s - 1) weights. A pose-channel is listed when S_O is at least
 * `AMPLITUDE_MIN_LEVELS`. It reads the record's rounded numbers, so the
 * shape test recomputes the list exactly.
 */
function amplitudeGateOf(pose: PoseRecord): GateEntry[] {
  const { bins } = pose;
  const dropped = E8_DROPPED_BINS.get(pose);
  if (bins === undefined || dropped === undefined) return [];
  const rule = SUN_CLOSE_RULE;
  const rings = meanRingRadii(pose).map((radius) =>
    ringAngleDegrees(pose.eyeRadii, radius),
  );
  const from = (rings[0] ?? NaN) + rule.EDGE_EXCLUSION_DEGREES;
  const to =
    pose.name === BEHIND_THE_EYE_POSE
      ? Infinity
      : (rings[4] ?? NaN) + rule.BACKGROUND_MARGIN_DEGREES;
  const predicted = new Set(
    bins.map((bin) => bin.bin).filter((bin) => !dropped.includes(bin)),
  );
  const tested = bins.filter((bin) => {
    const edge = bin.bin * rule.ANGLE_BIN_DEGREES;
    return (
      edge >= from &&
      edge < to &&
      predicted.has(bin.bin) &&
      (predicted.has(bin.bin - 1) || predicted.has(bin.bin + 1))
    );
  });
  return CHANNEL_NAMES.flatMap((channel, c) => {
    const unsaturated = tested.filter(
      (bin) => (bin.mean[c] ?? NaN) < rule.SATURATED_MIN_LEVEL,
    );
    if (unsaturated.length === 0) return [];
    const variance = (bin: BinRecord): number =>
      bin.sessions.reduce(
        (sum, session) => sum + (session.n - 1) * (session.sd[c] ?? NaN) ** 2,
        0,
      ) / bin.sessions.reduce((sum, session) => sum + session.n - 1, 0);
    const sOolite = Math.sqrt(
      unsaturated.reduce((sum, bin) => sum + variance(bin), 0) /
        unsaturated.length,
    );
    return sOolite >= rule.AMPLITUDE_MIN_LEVELS
      ? [
          {
            pose: pose.name,
            channel,
            sOolite: rounded(sOolite, BIN_DIGITS),
            bins: unsaturated.length,
          },
        ]
      : [];
  });
}

const AuditNotes = z.object({
  artefactAudit: z.array(
    z.object({
      pose: z.string(),
      verdict: z.enum(["none", "artefact"]),
      note: z.string().min(1),
    }),
  ),
});

/**
 * The artefact audit's entries (D-04): every band pose's candidates (A1, A2)
 * with the verdict someone gave after looking at the shots (A3). A pose with
 * no candidate needs no look; one with a candidate and no verdict fails the
 * run.
 */
function artefactAuditOf(
  poses: readonly PoseRecord[],
  notesFile: string | undefined,
): unknown[] {
  const notes =
    notesFile === undefined
      ? []
      : AuditNotes.parse(JSON.parse(readFileSync(notesFile, "utf8")))
          .artefactAudit;
  const pending: string[] = [];
  const entries = poses.flatMap((pose) => {
    if (pose.cells === undefined) return [];
    const candidates = artefactCandidates({
      eyeRadii: pose.eyeRadii,
      coronaFlare: pose.coronaFlare,
      coronaHues: pose.coronaHues,
      cells: pose.cells.map((cell): [number, number, ...number[]] => [
        cell[0] ?? NaN,
        cell[1] ?? NaN,
        ...cell.slice(2),
      ]),
    }).map((candidate) => ({
      kind: candidate.kind,
      bin: candidate.bin,
      sector: candidate.sector,
      channel: CHANNEL_NAMES[candidate.channel],
      secondDifference: rounded(candidate.secondDifference, CELL_DIGITS),
      threshold: rounded(candidate.threshold, CELL_DIGITS),
    }));
    const note = notes.find((entry) => entry.pose === pose.name);
    if (candidates.length > 0 && note === undefined) {
      pending.push(
        `${pose.name}: ${String(candidates.length)} candidates, ${candidates
          .slice(0, 12)
          .map(
            (c) =>
              `${c.kind} bin ${String(c.bin)} sector ${String(c.sector)} ${c.channel} D=${String(c.secondDifference)} (limit ${String(c.threshold)})`,
          )
          .join("; ")}`,
      );
    }
    return [
      {
        pose: pose.name,
        candidates,
        verdict: note?.verdict ?? "none",
        note:
          note?.note ??
          "No second difference of the cell means exceeds its threshold (A1, A2).",
      },
    ];
  });
  if (pending.length > 0) {
    fail(
      `the artefact audit has candidates without a verdict; look at the shots and pass --audit <file>:\n${pending.join("\n")}`,
    );
  }
  return entries;
}

function sourceRecord(runs: readonly Run[]): unknown {
  const first = runs[0];
  if (first === undefined) fail("no run directory");
  for (const run of runs) {
    if (
      run.header.oolite_version !== first.header.oolite_version ||
      run.header.appimage_sha256 !== first.header.appimage_sha256 ||
      run.probeVersion !== first.probeVersion ||
      run.renderer !== first.renderer ||
      run.setup.holdSeconds !== first.setup.holdSeconds
    ) {
      fail(
        `${run.directory}: its Oolite build, probe, renderer or hold differs from ${first.directory}`,
      );
    }
  }
  return {
    oolite: first.header.oolite_version,
    appimageSha256: first.header.appimage_sha256,
    renderer: first.renderer,
    measured: first.header.start_utc.slice(0, 10),
    probe: `wegolite-sun-close ${first.probeVersion}`,
    window: [SUN_CLOSE_VIEW.width, SUN_CLOSE_VIEW.height],
    fovValue: SUN_CLOSE_RULE.FOV_VALUE_DEGREES,
    detailLevel: first.setup.detailLevel,
    sdrToneMapper: first.setup.sdrToneMapper,
    bloom: "off after one F9 in flight, checked per session (bloomCheck)",
    sunGlareFilter: 1,
    nebulaMultiplier: Number(first.setup.nebulaMultiplier),
    holdSeconds: first.setup.holdSeconds,
    frameSpacing:
      "16 shots per pose and session, about 2.5 s apart (sleep 2 plus one grab); the first 3 s after the POSE line's log match",
    notCommitted:
      "The probe OXP, the run directories, the shots and the Oolite logs are CC BY-NC-SA Oolite output and stay outside the repository; only these numbers are committed.",
    sessions: runs.map((run) => ({
      session: run.setup.session,
      system: run.setup.system,
      systemId: run.setup.id,
      runDirectory: basename(run.directory),
      probeDirectory: `sun-close-${run.setup.session}`,
      start_utc: run.header.start_utc,
      image: run.wrapper.image,
      imageId: run.wrapper.image_id,
      wrapperGitSha: run.wrapper.git_sha,
      wrapperToolTree: run.wrapper.tool_tree,
      sunColor: run.setup.sunColor.split("_").map(Number),
      bloomCheck: {
        on: roundedRgb(run.bloomCheck.on, 3),
        off: roundedRgb(run.bloomCheck.off, 3),
      },
    })),
  };
}

function main(argv: readonly string[]): void {
  const notesFile = argv[0] === "--audit" ? argv[1] : undefined;
  const [directories, ...names] = argv[0] === "--audit" ? argv.slice(2) : argv;
  if (directories === undefined) {
    fail(
      "usage: read-captures.ts [--audit <file>] <run dir>[,<run dir>...] [<pose name>...]",
    );
  }
  const runs = directories.split(",").map(readRun);
  const poseNames =
    names.length > 0
      ? names
      : runs.flatMap((run, index) =>
          runs.findIndex((other) => other.setup.system === run.setup.system) ===
          index
            ? run.lines
                .filter((line) => line.text.startsWith("POSE "))
                .map((line) => parsePoseLine(line.text).name)
            : [],
        );
  const poses = poseNames.map((name) => {
    const sessions = runs
      .filter((run) =>
        run.lines.some(
          (line) =>
            line.text.includes(` name=${name} `) &&
            line.text.startsWith("POSE "),
        ),
      )
      .map((run) => readSessionPose(run, name));
    if (sessions.length === 0)
      fail(`${name}: no run directory logged this pose`);
    return poseRecord(name, sessions);
  });
  resolveBackgrounds(poses);
  const amplitudeGate = poses.flatMap(amplitudeGateOf);
  const artefactAudit = artefactAuditOf(poses, notesFile);
  process.stdout.write(
    `${JSON.stringify(
      {
        source: sourceRecord(runs),
        rule: SUN_CLOSE_RULE,
        poses,
        amplitudeGate,
        artefactAudit,
      },
      null,
      2,
    )}\n`,
  );
}

try {
  main(process.argv.slice(2));
} catch (error) {
  if (!(error instanceof CaptureError)) throw error;
  process.stderr.write(`read-captures: ${error.message}\n`);
  process.exitCode = 1;
}
