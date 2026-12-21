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

/** The variable that names a reference outside the repository. */
export const REFERENCE_VARIABLE = "WEGOLITE_ABANDONMENT_REFERENCE";

/** The committed reference: the judged sessions. */
const COMMITTED_REFERENCE = "tests/fixtures/oolite-reference/abandonment.json";

const count = z.number().int().min(0);
const seconds = z.number().min(0);
const sha256 = z.string().regex(/^[0-9a-f]{64}$/u);

/** How Oolite stepped while a case ran. */
const FrameSteps = z.strictObject({
  frames: z.number().int().min(1),
  /** Their sum, in game seconds. */
  seconds,
  largest: seconds,
});

/** One case of C1: the launches out of the first n rolls in log order. */
const HitCount = z
  .strictObject({ launches: count, rolls: z.number().int().min(1) })
  .refine(({ launches, rolls }) => launches <= rolls, {
    error: "more launches than rolls",
  });

const ValidStagedSession = z.strictObject({
  id: z.string().min(1),
  type: z.literal("A"),
  status: z.literal("valid"),
  /** The whole session on the wall clock, as the wrapper timed it. */
  lengthSeconds: seconds,
  frames: z.strictObject({ c1a: FrameSteps }),
  hits: z.strictObject({ c1a: HitCount }),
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
