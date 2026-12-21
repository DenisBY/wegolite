// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The Oolite side of the abandonment comparison (ROADMAP Phase 33, criterion
 * 3; QUAL-16; plan 33-04), as `derive.mjs` writes it from the logs of the two
 * throwaway probes: per session the raw counts of each case, never a verdict.
 * What each number means is the staging contract of
 * `./abandonment-thresholds.ts`.
 *
 * `readAbandonmentReference` is the one place where that file enters the
 * tests, so its schema is strict: an unknown key, a session without a status
 * and a count above its trials are refused. `kind` says what the numbers may
 * be used for; only a `judged` or a `confirmation` file is evidence.
 */

import { readFileSync } from "node:fs";

import { z } from "zod";

import { FLIGHT_SAMPLE_SECONDS } from "./abandonment-thresholds.js";

/** The variable that names a reference outside the repository. */
export const REFERENCE_VARIABLE = "WEGOLITE_ABANDONMENT_REFERENCE";

/** The committed reference: the judged sessions. */
const COMMITTED_REFERENCE = "tests/fixtures/oolite-reference/abandonment.json";

const count = z.number().int().min(0);
const trials = z.number().int().min(1);
const seconds = z.number().min(0);
const sha256 = z.string().regex(/^[0-9a-f]{64}$/u);

/** How Oolite stepped while a case ran. */
const FrameSteps = z.strictObject({
  frames: z.number().int().min(1),
  /** Their sum, in game seconds. */
  seconds,
  largest: seconds,
});

/** C0, one hull: ships with a pod out of ships. */
const FitCount = z
  .strictObject({ fitted: count, ships: trials })
  .refine(({ fitted, ships }) => fitted <= ships, {
    error: "more fitted ships than ships",
  });

/** C1, one case: the launches out of the first n rolls in log order. */
const HitCount = z
  .strictObject({ launches: count, rolls: trials })
  .refine(({ launches, rolls }) => launches <= rolls, {
    error: "more launches than rolls",
  });

/** C2, one hull: how far its launches lie from the source's formula. */
const LaunchResiduals = z
  .strictObject({
    launches: trials,
    /** Launches outside the bounds of `launchWithinSource`. */
    violations: count,
    /** The largest residual of any axis of the capsule's velocity, in m/s. */
    worstCapsule: z.number().min(0),
    /** The same of the ship's velocity change. */
    worstRecoil: z.number().min(0),
  })
  .refine(({ launches, violations }) => violations <= launches, {
    error: "more violations than launches",
  });

/** C3, one hull at one time after the launch: means over its capsules. */
const FlightSample = z.strictObject({
  seconds,
  capsules: trials,
  meanDistance: z.number().min(0),
  meanSpeed: z.number().min(0),
});

/** C3, one hull. */
const Flight = z.strictObject({
  /** The delay from the launch to the capsule's first choice. */
  firstChoice: z.strictObject({ capsules: trials, meanSeconds: seconds }),
  samples: z
    .array(FlightSample)
    .refine(
      (samples) =>
        samples.length === FLIGHT_SAMPLE_SECONDS.length &&
        samples.every((s, i) => s.seconds === FLIGHT_SAMPLE_SECONDS[i]),
      { error: "not one sample per time of FLIGHT_SAMPLE_SECONDS" },
    ),
});

/** C4, one place: what its capsules had chosen (`ChoiceCounts`). */
const Choices = z.strictObject({ station: count, planet: count, none: count });

/** C6, one kind: each explosion's time after the hand-off; the rest lived. */
const Hulks = z
  .strictObject({
    ships: trials,
    /** Hulks whose state was not `HULK_STATE`. */
    stateMismatches: count,
    explosions: z.array(seconds),
  })
  .refine(
    ({ ships, stateMismatches, explosions }) =>
      stateMismatches <= ships && explosions.length <= ships,
    { error: "more hulks counted than ships" },
  );

const ValidStagedSession = z.strictObject({
  id: z.string().min(1),
  type: z.literal("A"),
  status: z.literal("valid"),
  /** The whole session on the wall clock, as the wrapper timed it. */
  lengthSeconds: seconds,
  /** C2 until the hand-off, C3 while its capsules flew. */
  frames: z.strictObject({
    c0: FrameSteps,
    c1a: FrameSteps,
    c1b: FrameSteps,
    "c1c-eighth": FrameSteps,
    "c1c-sixty-four": FrameSteps,
    "c1c-no-pod": FrameSteps,
    c2: FrameSteps,
    c3: FrameSteps,
    c4: FrameSteps,
    c6: FrameSteps,
  }),
  fits: z.strictObject({
    "cobra3-trader": FitCount,
    "cobra3-pirate": FitCount,
    python: FitCount,
    ferdelance: FitCount,
    viper: FitCount,
    adder: FitCount,
  }),
  hits: z.strictObject({
    c1a: HitCount,
    c1b: HitCount,
    "c1c-eighth": HitCount,
    "c1c-sixty-four": HitCount,
    "c1c-no-pod": HitCount,
  }),
  launches: z.strictObject({
    viper: LaunchResiduals,
    "cobra3-trader": LaunchResiduals,
    python: LaunchResiduals,
  }),
  flights: z.strictObject({
    viper: Flight,
    "cobra3-trader": Flight,
    python: Flight,
  }),
  choices: z.strictObject({ N: Choices, W0: Choices, P: Choices }),
  hulks: z.strictObject({ viper: Hulks, "cobra3-trader": Hulks }),
});

/** A session that does not count is listed with its reason and no number. */
const VoidSession = z.strictObject({
  id: z.string().min(1),
  type: z.enum(["A", "B"]),
  status: z.literal("void"),
  reason: z.string().min(1),
  detail: z.string(),
});

const ReferenceSchema = z.strictObject({
  kind: z.enum(["smoke", "rehearsal", "judged", "confirmation"]),
  source: z.strictObject({
    oolite: z.literal("1.93.1-255"),
    appimageSha256: sha256,
    imageId: z.string().regex(/^sha256:[0-9a-f]{64}$/u),
    probeSha256: z.strictObject({ A: sha256 }),
    deriveSha256: sha256,
    /** The scripts and tables of the image against the pinned checkout. */
    hashCheck: z.strictObject({
      files: z.number().int().min(1),
      equal: z.literal(true),
    }),
    /** The day of the last session. */
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/u),
  }),
  sessions: z
    .array(z.discriminatedUnion("status", [ValidStagedSession, VoidSession]))
    .min(1),
});

export type AbandonmentReference = z.infer<typeof ReferenceSchema>;

/** A session of type A that counts. */
export type StagedSession = z.infer<typeof ValidStagedSession>;

/** Checks a parsed reference file; throws on anything the schema refuses. */
export function parseAbandonmentReference(
  content: unknown,
): AbandonmentReference {
  return ReferenceSchema.parse(content);
}

/**
 * Reads the reference at `path`, else at the path in
 * `WEGOLITE_ABANDONMENT_REFERENCE`, else the committed one.
 */
export function readAbandonmentReference(path?: string): AbandonmentReference {
  const file = path ?? process.env[REFERENCE_VARIABLE] ?? COMMITTED_REFERENCE;
  return parseAbandonmentReference(JSON.parse(readFileSync(file, "utf8")));
}

/** The sessions of type A that count, in the file's order. */
export function stagedSessions(
  reference: AbandonmentReference,
): readonly StagedSession[] {
  return reference.sessions.filter((session) => session.status === "valid");
}
