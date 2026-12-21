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

import {
  FLIGHT_SAMPLE_SECONDS,
  JOURNEY_PLANET_CAPSULES,
  JOURNEY_STATION_CAPSULES,
  TYPE_B_MAX_EXTRA,
  TYPE_B_SESSIONS,
} from "./abandonment-thresholds.js";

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

/** C5, one capsule from the move to its end. */
const Journey = z.strictObject({
  body: z.enum(["station", "planet"]),
  /** Its state at the move. */
  start: z.strictObject({
    /** To the centre of the body it is bound for. */
    distance: z.number().min(0),
    speed: z.number().min(0),
    drift: z.number().min(0),
  }),
  /** "flying": still under way at the cap. */
  outcome: z.enum(["docked", "landed", "destroyed", "flying"]),
  /** From the move to the outcome. */
  seconds,
});

const bodyCount = (journeys: readonly { body: string }[], body: string) =>
  journeys.filter((journey) => journey.body === body).length;

const ValidJourneySession = z.strictObject({
  id: z.string().min(1),
  type: z.literal("B"),
  status: z.literal("valid"),
  lengthSeconds: seconds,
  frames: z.strictObject({ c5: FrameSteps }),
  journeys: z
    .array(Journey)
    .refine(
      (journeys) =>
        journeys.length ===
          JOURNEY_STATION_CAPSULES + JOURNEY_PLANET_CAPSULES &&
        bodyCount(journeys, "station") === JOURNEY_STATION_CAPSULES,
      { error: "not the four capsules of a type B session" },
    ),
});

/** The reason of a type B session that lost one of its four capsules. */
const GONE = "gone";

/** A session that does not count is listed with its reason and no number. */
const VoidSession = z.strictObject({
  id: z.string().min(1),
  type: z.enum(["A", "B"]),
  status: z.literal("void"),
  reason: z.string().min(1),
  detail: z.string(),
});

const Session = z.discriminatedUnion("status", [
  z.discriminatedUnion("type", [ValidStagedSession, ValidJourneySession]),
  VoidSession,
]);

/**
 * Whether the type B sessions of a judged file are complete: all of them valid
 * with at most the allowed replacements, or fewer because one more than the
 * allowance ended as "gone" (thresholds file, "Scooped").
 */
function journeysComplete(
  sessions: readonly z.infer<typeof Session>[],
): boolean {
  const ofTypeB = sessions.filter(({ type }) => type === "B");
  const valid = ofTypeB.filter(({ status }) => status === "valid").length;
  const gone = ofTypeB.filter(
    (session) => session.status === "void" && session.reason === GONE,
  ).length;
  return gone <= TYPE_B_MAX_EXTRA
    ? valid === TYPE_B_SESSIONS
    : gone === TYPE_B_MAX_EXTRA + 1 && valid < TYPE_B_SESSIONS;
}

const ReferenceSchema = z
  .strictObject({
    kind: z.enum(["smoke", "rehearsal", "judged", "confirmation"]),
    source: z.strictObject({
      oolite: z.literal("1.93.1-255"),
      appimageSha256: sha256,
      imageId: z.string().regex(/^sha256:[0-9a-f]{64}$/u),
      probeSha256: z.strictObject({ A: sha256, B: sha256 }),
      deriveSha256: sha256,
      /** The scripts and tables of the image against the pinned checkout. */
      hashCheck: z.strictObject({
        files: z.number().int().min(1),
        equal: z.literal(true),
      }),
      /** The day of the last session. */
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/u),
    }),
    sessions: z.array(Session).min(1),
  })
  .refine(
    ({ kind, sessions }) => kind !== "judged" || journeysComplete(sessions),
    { error: "neither every type B session nor the end of the allowance" },
  );

export type AbandonmentReference = z.infer<typeof ReferenceSchema>;

/** A session of type A that counts. */
export type StagedSession = z.infer<typeof ValidStagedSession>;

/** A session of type B that counts. */
export type JourneySession = z.infer<typeof ValidJourneySession>;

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
  return reference.sessions.filter(
    (session) => session.status === "valid" && session.type === "A",
  );
}

/**
 * The sessions of type B that count, in the file's order, or "not measured"
 * when more of them ended as "gone" than the allowance replaces.
 */
export function journeySessions(
  reference: AbandonmentReference,
): readonly JourneySession[] | "not measured" {
  const gone = reference.sessions.filter(
    (session) =>
      session.type === "B" &&
      session.status === "void" &&
      session.reason === GONE,
  );
  if (gone.length > TYPE_B_MAX_EXTRA) return "not measured";
  return reference.sessions.filter(
    (session) => session.status === "valid" && session.type === "B",
  );
}
