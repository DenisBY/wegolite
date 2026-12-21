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
import type { StagedSession } from "./abandonment-reference.js";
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

/** What a scenario prints for the side that plan 33-06 stages. */
const NOT_STAGED = "Wegolite not staged before plan 33-06";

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

/** The keys of a session's record, with their own type. */
function keysOf<Key extends string>(record: Readonly<Record<Key, unknown>>) {
  return Object.keys(record) as Key[];
}

/** One line per session; a reference without a session is not a reading. */
function printOoliteSide(
  scenario: string,
  lineOf: (session: StagedSession) => string,
): void {
  expect(sessions.length).toBeGreaterThan(0);
  for (const session of sessions) {
    print(`${scenario} Oolite ${session.id}: ${lineOf(session)}`);
  }
  print(`${scenario} ${NOT_STAGED}`);
}

describe("C0", () => {
  it("should read which ships carry a pod in Oolite", () => {
    printOoliteSide("C0", ({ fits }) =>
      keysOf(fits)
        .map((hull) => {
          const { fitted, ships } = fits[hull];
          return `${hull} ${String(fitted)}/${String(ships)}`;
        })
        .join(", "),
    );
  });
});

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

describe("C1b and C1c", () => {
  it("should read the other hits in Oolite", () => {
    printOoliteSide("C1", ({ hits }) =>
      keysOf(hits)
        .filter((id) => id !== "c1a")
        .map((id) => `${id} ${shown(pooled([hits[id]]))}`)
        .join(", "),
    );
  });
});

describe("C2", () => {
  it("should read how far Oolite's launches lie from the source's formula", () => {
    printOoliteSide("C2", ({ launches }) =>
      keysOf(launches)
        .map((hull) => {
          const { violations, worstCapsule, worstRecoil, ...rest } =
            launches[hull];
          return (
            `${hull} ${String(violations)}/${String(rest.launches)} outside, ` +
            `worst ${worstCapsule.toFixed(3)} and ${worstRecoil.toFixed(4)} m/s`
          );
        })
        .join("; "),
    );
  });
});

describe("C3", () => {
  it("should read the capsules' first 30 seconds in Oolite", () => {
    printOoliteSide("C3", ({ flights, frames }) => {
      const step = frames.c3.seconds / frames.c3.frames;
      const hulls = keysOf(flights).map((hull) => {
        const { firstChoice, samples } = flights[hull];
        const means = samples.map(
          (at) =>
            `${String(at.seconds)} s ${at.meanDistance.toFixed(1)} m ` +
            `${at.meanSpeed.toFixed(2)} m/s`,
        );
        return `${hull} choice after ${firstChoice.meanSeconds.toFixed(3)} s, ${means.join(", ")}`;
      });
      return `mean step ${step.toFixed(4)} s; ${hulls.join("; ")}`;
    });
  });
});

describe("C4", () => {
  it("should read what Oolite's capsules choose", () => {
    printOoliteSide("C4", ({ choices }) =>
      keysOf(choices)
        .map((point) => {
          const { station, planet, none } = choices[point];
          return `${point} station ${String(station)}, planet ${String(planet)}, none ${String(none)}`;
        })
        .join("; "),
    );
  });
});

describe("C6", () => {
  it("should read what becomes of Oolite's hulks", () => {
    printOoliteSide("C6", ({ frames, hulks }) => {
      const kinds = keysOf(hulks).map((hull) => {
        const { ships, stateMismatches, explosions } = hulks[hull];
        const times = explosions.map((s) => s.toFixed(3)).join(" ");
        return (
          `${hull} ${String(stateMismatches)}/${String(ships)} in another state, ` +
          `${String(explosions.length)} exploded ${times}`.trim()
        );
      });
      return `largest step ${frames.c6.largest.toFixed(4)} s; ${kinds.join("; ")}`;
    });
  });
});
