// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Missile flights and blasts recorded from Oolite 1.93.1-255 (Phase 35 plan
 * 01), and the tolerances a port is held to.
 *
 * `tests/fixtures/oolite-reference/missile-flights.json` and
 * `missile-blast.json` hold the numbers as Oolite printed them, in Oolite's
 * axes, one frame, step or row per line; each file states the order of its
 * places in `columns` and its rules in `convention`. This module is the only
 * reader. It checks the files strictly, maps the places to names and changes
 * the axes, `S = diag(1, 1, -1)`: z of every position, velocity and direction
 * is negated here, once. Scalars (flight speed, roll and pitch rate, accuracy)
 * stay as Oolite holds them, so a port that counts a rate the other way round
 * converts it itself.
 *
 * The tolerances were written before any port existed. A row outside one of
 * them is a dispute to record and never a reason for a wider tolerance (D-10).
 * There is no free-run tolerance for a launch from a moving ship's stern
 * (`stern5`, `behind0`): Oolite changed the order in which it updated missile
 * and target during those flights, so they are not among the flights here.
 */

import { readFileSync } from "node:fs";

import { z } from "zod";

import { vec } from "../../src/sim/math.js";
import type { Vec3 } from "../../src/sim/math.js";

/** One step from a recorded state: the replay of the recordings reached 0.00016 m; the log prints six decimals. */
export const MISSILE_STEP_TOLERANCE_M = 0.001;
/** The same step's forward and up: the replay reached 0.000001 rad, the last printed decimal. */
export const MISSILE_STEP_TOLERANCE_RAD = 0.00001;
/** A whole flight from its first homing frame: the replay reached 0.0024 m over up to 2,454 steps. */
export const MISSILE_FREE_RUN_TOLERANCE_M = 0.01;
/** Decimals of a blast's damage: the formula reached 0.0001 on every row (Oolite's floats, near 250). */
export const MISSILE_BLAST_DECIMALS = 3;

/** A missile's pose. */
export interface RecordedPose {
  readonly position: Vec3;
  readonly forward: Vec3;
  readonly up: Vec3;
}

/** A missile's whole state on a frame. */
export interface RecordedMissile extends RecordedPose {
  /** The total velocity: forward times `flightSpeed`, plus `drift`. */
  readonly velocity: Vec3;
  readonly flightSpeed: number;
  readonly rollRate: number;
  readonly pitchRate: number;
  /** What the launch left over; not logged, worked out from the velocity, and none below 0.01 m/s. */
  readonly drift: Vec3;
}

/** The target as a step sees it. */
export interface RecordedTarget {
  readonly position: Vec3;
  readonly velocity: Vec3;
  readonly forward: Vec3;
}

/** One step of a flight. */
export interface RecordedFlightStep {
  readonly dt: number;
  /** The target sample this step takes. */
  readonly target: RecordedTarget;
  /** The missile after the step, on every tenth step. */
  readonly missile?: RecordedPose;
  /** The logged position behind `target`, on every tenth step of a flight whose target moves. */
  readonly recordedTargetPosition?: Vec3;
}

/** A flight from its first homing frame to its end. */
export interface RecordedFlight {
  readonly name: string;
  /** The missile's name in the recording. */
  readonly label: string;
  readonly accuracy: number;
  /** Each step takes the target as it stood on the frame before the step. */
  readonly targetSample: "before";
  /** Seconds from the launch (not from the first step) to the end. */
  readonly flightSeconds: number;
  /** The frame before the first step. */
  readonly start: RecordedMissile;
  readonly steps: readonly RecordedFlightStep[];
}

/** One step on its own, with the recorded state on both sides. */
export interface RecordedStep {
  readonly accuracy: number;
  readonly before: RecordedMissile;
  readonly dt: number;
  readonly target: RecordedTarget;
  readonly after: RecordedMissile;
}

/** One ship damaged by a detonation. */
export interface RecordedBlast {
  readonly detonation: string;
  readonly victim: string;
  /** `after`: Oolite had already moved the victim in the frame of the blast. */
  readonly victimPose: "before" | "after";
  readonly missilePosition: Vec3;
  readonly missileVelocity: Vec3;
  readonly victimPosition: Vec3;
  readonly victimVelocity: Vec3;
  readonly victimRadius: number;
  readonly amount: number;
}

/** A number as the log prints it: a plain decimal, trailing zeros allowed. */
const PlainDecimal = z
  .string()
  .regex(/^-?\d+(\.\d+)?$/)
  .transform(Number)
  .refine(Number.isFinite, { message: "not a finite number" });

const axes = (name: string) => [`${name}X`, `${name}Y`, `${name}Z`];
const POSE_COLUMNS = [...axes("position"), ...axes("forward"), ...axes("up")];
const STATE_COLUMNS = [
  ...axes("position"),
  ...axes("velocity"),
  ...axes("forward"),
  ...axes("up"),
  "flightSpeed",
  "rollRate",
  "pitchRate",
];
const TARGET_COLUMNS = [
  ...axes("targetPosition"),
  ...axes("targetVelocity"),
  ...axes("targetForward"),
];
const FLIGHT_COLUMNS = {
  state: STATE_COLUMNS,
  target: TARGET_COLUMNS,
  frame: ["dt"],
  frameTenth: ["dt", ...POSE_COLUMNS],
  frameTenthMoving: ["dt", ...POSE_COLUMNS, ...axes("targetPosition")],
  step: [
    ...STATE_COLUMNS,
    "dt",
    ...TARGET_COLUMNS,
    ...STATE_COLUMNS.map(
      (name) => `after${name.charAt(0).toUpperCase()}${name.slice(1)}`,
    ),
  ],
};
const BLAST_NUMBER_COLUMNS = [
  ...axes("missilePosition"),
  ...axes("missileVelocity"),
  ...axes("victimPosition"),
  ...axes("victimVelocity"),
  "victimRadius",
  "amount",
];

/** The file's own list of places must be the one this reader takes. */
const columnList = (names: readonly string[]) =>
  z.array(z.string()).refine((list) => list.join() === names.join(), {
    message: `the places are not ${names.join()}`,
  });
const numbers = (names: readonly string[]) =>
  z.array(PlainDecimal).length(names.length);

const Source = z.strictObject({
  oolite: z.literal("1.93.1-255"),
  appimageSha256: z.string().regex(/^[0-9a-f]{64}$/),
  wrapperGitSha: z.string().min(1),
  wrapperToolTree: z.string().min(1),
  measured: z.string().regex(/^\d{4}-\d\d-\d\d$/),
  probe: z.string().min(1),
  note: z.string().min(1),
});

const FlightFile = z.strictObject({
  source: Source,
  axes: z.string().min(1),
  convention: z.string().min(1),
  columns: z.strictObject({
    state: columnList(FLIGHT_COLUMNS.state),
    target: columnList(FLIGHT_COLUMNS.target),
    frame: columnList(FLIGHT_COLUMNS.frame),
    frameTenth: columnList(FLIGHT_COLUMNS.frameTenth),
    frameTenthMoving: columnList(FLIGHT_COLUMNS.frameTenthMoving),
    step: columnList(FLIGHT_COLUMNS.step),
  }),
  flights: z.array(
    z.strictObject({
      name: z.string().min(1),
      label: z.string().min(1),
      accuracy: PlainDecimal,
      targetSample: z.literal("before"),
      flightSeconds: PlainDecimal,
      start: numbers(FLIGHT_COLUMNS.state),
      target: numbers(FLIGHT_COLUMNS.target),
      frames: z.array(z.array(PlainDecimal)).min(1),
    }),
  ),
  steps: z.strictObject({
    flight: z.string().min(1),
    accuracy: PlainDecimal,
    targetSample: z.literal("before"),
    rows: z.array(numbers(FLIGHT_COLUMNS.step)),
  }),
});
type FlightRecord = z.infer<typeof FlightFile>["flights"][number];

const BlastFile = z.strictObject({
  source: Source,
  axes: z.string().min(1),
  convention: z.string().min(1),
  columns: z.strictObject({
    row: columnList([
      "detonation",
      "victim",
      "victimPose",
      ...BLAST_NUMBER_COLUMNS,
    ]),
  }),
  rows: z.array(
    z
      .tuple([
        z.string().min(1),
        z.string().min(1),
        z.enum(["before", "after"]),
      ])
      .rest(PlainDecimal)
      .refine((row) => row.length === 3 + BLAST_NUMBER_COLUMNS.length, {
        message: "wrong number of places",
      }),
  ),
});

/** Reads the places of one line in order, and changes the axes of its vectors. */
class Places {
  private next = 0;
  constructor(private readonly line: readonly number[]) {}

  scalar(): number {
    const value = this.line[this.next++];
    if (value === undefined) throw new Error("the line has too few places");
    return value;
  }

  /** The one place where Oolite's axes become ours (`0 - z`, so that no -0 arises). */
  vector(): Vec3 {
    const x = this.scalar();
    const y = this.scalar();
    return vec(x, y, 0 - this.scalar());
  }

  pose(): RecordedPose {
    return {
      position: this.vector(),
      forward: this.vector(),
      up: this.vector(),
    };
  }

  target(): RecordedTarget {
    return {
      position: this.vector(),
      velocity: this.vector(),
      forward: this.vector(),
    };
  }

  missile(): RecordedMissile {
    const position = this.vector();
    const velocity = this.vector();
    const forward = this.vector();
    const up = this.vector();
    const flightSpeed = this.scalar();
    const left = along(velocity, forward, -flightSpeed);
    return {
      position,
      velocity,
      forward,
      up,
      flightSpeed,
      rollRate: this.scalar(),
      pitchRate: this.scalar(),
      drift: Math.hypot(left.x, left.y, left.z) < 0.01 ? vec(0, 0, 0) : left,
    };
  }
}

/** `from` plus `direction` times `factor`. */
function along(from: Vec3, direction: Vec3, factor: number): Vec3 {
  return vec(
    from.x + direction.x * factor,
    from.y + direction.y * factor,
    from.z + direction.z * factor,
  );
}

function flightOf(record: FlightRecord): RecordedFlight {
  const first = new Places(record.target).target();
  const moving = Math.hypot(...record.target.slice(3, 6)) > 0;
  const tenth = moving
    ? FLIGHT_COLUMNS.frameTenthMoving
    : FLIGHT_COLUMNS.frameTenth;
  let target = first;
  const steps = record.frames.map((line, index): RecordedFlightStep => {
    const sampled = (index + 1) % 10 === 0;
    const expected = sampled ? tenth.length : FLIGHT_COLUMNS.frame.length;
    if (line.length !== expected) {
      throw new Error(
        `${record.name}, step ${index + 1}: ${line.length} places, not ${expected}`,
      );
    }
    const places = new Places(line);
    const dt = places.scalar();
    const seen = target;
    target = { ...first, position: along(seen.position, first.velocity, dt) };
    if (!sampled) return { dt, target: seen };
    const missile = places.pose();
    return moving
      ? { dt, target: seen, missile, recordedTargetPosition: places.vector() }
      : { dt, target: seen, missile };
  });
  return {
    name: record.name,
    label: record.label,
    accuracy: record.accuracy,
    targetSample: record.targetSample,
    flightSeconds: record.flightSeconds,
    start: new Places(record.start).missile(),
    steps,
  };
}

/** Checks and reads the contents of `missile-flights.json`. */
export function parseMissileFlights(json: unknown): {
  readonly flights: readonly RecordedFlight[];
  readonly steps: readonly RecordedStep[];
} {
  const file = FlightFile.parse(json);
  return {
    flights: file.flights.map(flightOf),
    steps: file.steps.rows.map((row) => {
      const places = new Places(row);
      return {
        accuracy: file.steps.accuracy,
        before: places.missile(),
        dt: places.scalar(),
        target: places.target(),
        after: places.missile(),
      };
    }),
  };
}

/** Checks and reads the contents of `missile-blast.json`. */
export function parseMissileBlasts(json: unknown): readonly RecordedBlast[] {
  return BlastFile.parse(json).rows.map(
    ([detonation, victim, victimPose, ...line]) => {
      const places = new Places(line);
      return {
        detonation,
        victim,
        victimPose,
        missilePosition: places.vector(),
        missileVelocity: places.vector(),
        victimPosition: places.vector(),
        victimVelocity: places.vector(),
        victimRadius: places.scalar(),
        amount: places.scalar(),
      };
    },
  );
}

function fixture(name: string): unknown {
  return JSON.parse(
    readFileSync(
      new URL(`../fixtures/oolite-reference/${name}`, import.meta.url),
      "utf8",
    ),
  );
}

const recorded = parseMissileFlights(fixture("missile-flights.json"));
const blasts = parseMissileBlasts(fixture("missile-blast.json"));

/** The six recorded flights, from the first homing frame to the end. */
export function missileFlights(): readonly RecordedFlight[] {
  return recorded.flights;
}

/** 200 consecutive steps of `cross5`, each with its state before and after. */
export function missileSteps(): readonly RecordedStep[] {
  return recorded.steps;
}

/** Every ship that the 18 recorded detonations damaged, 30 in all. */
export function missileBlasts(): readonly RecordedBlast[] {
  return blasts;
}
