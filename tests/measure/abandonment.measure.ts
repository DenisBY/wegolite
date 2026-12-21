// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The comparison of NPC abandonment and escape capsules with headless Oolite
 * (ROADMAP Phase 33, criterion 3; QUAL-16, D-07; plan 33-04): `npx vitest run
 * --config vitest.measure.config.ts tests/measure/abandonment.measure.ts`, run
 * by hand. A measurement outside every gate: it prints both sides and the
 * verdict of each scenario and fails only when a run is missing or is not a
 * reading, never on a verdict.
 *
 * Every count, epoch and verdict is the frozen module's
 * (`./abandonment-thresholds.ts`). The Oolite side is
 * `./abandonment-reference.ts`, whose `kind` stands before every line: SMOKE
 * numbers prove the chain and are discarded. The Wegolite side is
 * `./abandonment-stage.ts`.
 */

import { describe, expect, it } from "vitest";

import {
  readAbandonmentReference,
  stagedSessions,
} from "./abandonment-reference.js";
import { stageHitCase } from "./abandonment-stage.js";
import type { HitCount } from "./abandonment-stage.js";
import {
  HIT_CASES,
  hitCaseVerdict,
  SMOKE_EPOCH,
} from "./abandonment-thresholds.js";
import type { HitCase } from "./abandonment-thresholds.js";
import type { Proportion } from "./oolite-comparison-thresholds.js";

const reference = readAbandonmentReference();
const sessions = stagedSessions(reference);

/** Plan 33-06 adds the judged, rehearsal and confirmation epochs. */
function epochs(): readonly number[] {
  if (reference.kind !== "smoke") {
    throw new Error(`a ${reference.kind} reference needs plan 33-06`);
  }
  return [SMOKE_EPOCH];
}

function print(line: string): void {
  console.info(`${reference.kind.toUpperCase()} ${line}`);
}

function pooled(counts: readonly HitCount[]): Proportion {
  return {
    successes: counts.reduce((sum, { launches }) => sum + launches, 0),
    trials: counts.reduce((sum, { rolls }) => sum + rolls, 0),
  };
}

function shown({ successes, trials }: Proportion): string {
  return `${String(successes)}/${String(trials)}`;
}

function hitCaseOf(id: HitCase["id"]): HitCase {
  const hitCase = HIT_CASES.find((entry) => entry.id === id);
  if (hitCase === undefined) throw new Error(`no case ${id}`);
  return hitCase;
}

describe("C1a", () => {
  it("should read both sides of a hit that leaves less than an eighth", () => {
    // Arrange
    const hitCase = hitCaseOf("c1a");

    // Act
    const oolite = pooled(sessions.map((session) => session.hits.c1a));
    const wegolite = pooled(
      epochs().map((epoch) =>
        stageHitCase(epoch, hitCase, hitCase.rollsPerSession),
      ),
    );

    // Assert: both sides are readings; the verdict is printed, not asserted.
    expect(oolite.trials).toBeGreaterThan(0);
    expect(wegolite.trials).toBeGreaterThan(0);
    print(
      `C1a Oolite ${shown(oolite)}, Wegolite ${shown(wegolite)}: ` +
        hitCaseVerdict(hitCase, wegolite, oolite),
    );
  });
});
