// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The count check of the Oolite side of the repopulation comparison (plan
 * 26-04, Task 2): the frozen samples hold at least `MIN_RUNS_PER_SYSTEM`
 * composition runs for every comparison system, each with its census at 0 and
 * at `T_END_SECONDS`, and at least `MIN_RUNS_PER_SYSTEM` clean arrivals at the
 * Qudira witchpoint unless T6 is recorded as not measured with a reason. In
 * the unit project, so the full suite keeps checking the frozen data.
 */

import { describe, expect, it } from "vitest";

import {
  COMPARISON_SYSTEMS,
  MIN_RUNS_PER_SYSTEM,
  T_END_SECONDS,
} from "./oolite-comparison-thresholds.js";
import { OOLITE_REPOP_SAMPLES } from "./oolite-repop-samples.js";

describe("the Oolite repopulation samples", () => {
  it.each(COMPARISON_SYSTEMS.map((system) => [system.name, system] as const))(
    "%s has at least MIN_RUNS_PER_SYSTEM composition runs, each with its censuses at 0 and at T_END_SECONDS",
    (_name, system) => {
      const samples = OOLITE_REPOP_SAMPLES.systems.filter(
        (entry) => entry.systemId === system.systemId,
      );
      expect(samples).toHaveLength(1);
      const runs = samples[0]?.runs ?? [];
      expect(runs.length).toBeGreaterThanOrEqual(MIN_RUNS_PER_SYSTEM);
      expect(new Set(runs.map((run) => run.run)).size).toBe(runs.length);
      for (const run of runs) {
        const times = run.censuses.map((census) => census.t);
        expect(times, run.run).toContain(0);
        expect(times, run.run).toContain(T_END_SECONDS);
        expect(run.repopulationCalls, run.run).toBeGreaterThan(0);
      }
    },
  );

  it("records the Qudira arrivals for T6, or T6 as not measured with its reason", () => {
    const arrival = OOLITE_REPOP_SAMPLES.arrival;
    if (arrival.kind === "notMeasured") {
      expect(arrival.reason.trim()).not.toBe("");
      return;
    }
    const qudira = COMPARISON_SYSTEMS.find((system) => system.government === 0);
    expect(arrival.systemId).toBe(qudira?.systemId);
    expect(arrival.runs.length).toBeGreaterThanOrEqual(MIN_RUNS_PER_SYSTEM);
    expect(new Set(arrival.runs.map((run) => run.run)).size).toBe(
      arrival.runs.length,
    );
    for (const run of arrival.runs) {
      expect(run.attacked, run.run).toBe(run.attackSeconds !== null);
    }
  });
});
