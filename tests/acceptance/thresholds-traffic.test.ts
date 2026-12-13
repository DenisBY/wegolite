// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Self-tests of the Phase 26 thresholds modules (plan 26-01): the traffic
 * acceptance thresholds (`thresholds-traffic.ts`), the Oolite comparison's
 * thresholds (`tests/measure/oolite-comparison-thresholds.ts`) and the
 * repopulation soak's rules (`tests/measure/repop-soak-rules.ts`) hold their
 * committed values, every system they name is a real galaxy-0 system of the
 * stated government, and every statistical test judges fixed examples whose
 * expected verdicts were worked out by hand.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { TICKS_PER_SECOND } from "../../src/sim/ai/time.js";
import { MAX_ENTITIES } from "../../src/sim/world/ids.js";
import { POPULATION_ENTITY_LIMIT } from "../../src/sim/world/limits.js";
import { galaxy0 } from "../helpers/ai-world.js";
import {
  behaviourFractionsAgree,
  COMPARISON_SYSTEMS,
  compositionWithinBound,
  countedRole,
  MIN_RUNS_PER_SYSTEM,
  poissonCountsAgree,
  poissonInterval,
  proportionsAgree,
  ratesAgree,
  summarise,
  T1_EXCEPTIONS,
  T_END_SECONDS,
} from "../measure/oolite-comparison-thresholds.js";
import type { CensusShip } from "../measure/oolite-comparison-thresholds.js";
import {
  classifySoakReading,
  classifyWorstLoadReading,
  COMMITTED_REPOPULATION_ENTITY_LIMIT,
  RAISE_PEAK_ENTITIES,
  SOAK_STEPS,
  SOAK_WORLD,
  STEP_P99_BUDGET_MS,
  WORST_LOAD_WORLD,
} from "../measure/repop-soak-rules.js";
import type { SoakReading } from "../measure/repop-soak-rules.js";
import {
  ANARCHY_SYSTEM_ID,
  IDLE_WINDOW_TICKS,
  MAX_IDLE_WINDOWS,
  MAX_LIVE_ENTITIES,
  POLICED_SYSTEM_ID,
  TRAFFIC_HORIZON_TICKS,
  TRAFFIC_RULES,
  TRAFFIC_RUN_FLOORS,
  TRAFFIC_SEEDS,
} from "./thresholds-traffic.js";

describe("TRAFFIC_SEEDS", () => {
  it("should hold Onisqu and Teanrebi at lifecycle epochs 1 to 10 each", () => {
    // Arrange
    const epochs = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

    // Act
    const seeds = TRAFFIC_SEEDS.map((seed) => `${seed.systemId}@${seed.epoch}`);

    // Assert
    expect(seeds).toEqual([
      ...epochs.map((epoch) => `g0-s219@${epoch}`),
      ...epochs.map((epoch) => `g0-s18@${epoch}`),
    ]);
  });

  it("should hold 20 distinct seeds", () => {
    // Act
    const keys = new Set(
      TRAFFIC_SEEDS.map((seed) => `${seed.systemId}@${seed.epoch}`),
    );

    // Assert
    expect(keys.size).toBe(20);
  });

  it.each(TRAFFIC_SEEDS.map((seed) => [seed.systemId] as const))(
    "should parse the system id %s as a galaxy-0 system",
    (systemId) => {
      // Act
      const parsed = parseSystemId(systemId);

      // Assert
      expect(parsed?.galaxy).toBe(0);
      expect(galaxy0().some((entry) => entry.id === systemId)).toBe(true);
    },
  );

  it("should run an anarchy whose tech level lets the Aegis raiders fire", () => {
    // Act
    const onisqu = systemRecord(ANARCHY_SYSTEM_ID);

    // Assert
    expect(onisqu).toMatchObject({
      name: "Onisqu",
      government: 0,
      techLevelRaw: 5,
    });
  });

  it("should run a corporate state for the police traffic", () => {
    // Act
    const teanrebi = systemRecord(POLICED_SYSTEM_ID);

    // Assert
    expect(teanrebi).toMatchObject({ name: "Teanrebi", government: 7 });
  });
});

describe("the traffic horizon and the idle window", () => {
  it("should fly 300 simulated seconds per seed", () => {
    // Assert
    expect(TRAFFIC_HORIZON_TICKS).toBe(36_000);
    expect(TRAFFIC_HORIZON_TICKS).toBe(300 * TICKS_PER_SECOND);
  });

  it("should allow three 60 s reconsider periods of idling", () => {
    // Assert
    expect(IDLE_WINDOW_TICKS).toBe(21_600);
    expect(IDLE_WINDOW_TICKS).toBe(3 * 60 * TICKS_PER_SECOND);
    expect(MAX_IDLE_WINDOWS).toBe(0);
  });

  it("should catch a ship idle from before 120 s to the end of the run", () => {
    // Act
    const latestDetectableStart = TRAFFIC_HORIZON_TICKS - IDLE_WINDOW_TICKS;

    // Assert
    expect(latestDetectableStart).toBe(14_400);
    expect(latestDetectableStart).toBe(120 * TICKS_PER_SECOND);
  });
});

describe("the per-seed rules and the run floors", () => {
  it("should bound the live entities by the world's MAX_ENTITIES", () => {
    // Assert
    expect(MAX_LIVE_ENTITIES).toBe(MAX_ENTITIES);
  });

  it("should state the rules R1 to R8 in order", () => {
    // Act
    const ids = TRAFFIC_RULES.map((rule) => rule.id);

    // Assert
    expect(ids).toEqual(["R1", "R2", "R3", "R4", "R5", "R6", "R7", "R8"]);
  });

  it("should fault every AI fault site under R1", () => {
    // Act
    const r1 = TRAFFIC_RULES.find((rule) => rule.id === "R1");

    // Assert
    expect(r1?.text).toMatch(/think.*event.*idleFallback.*noBehaviour/);
  });

  it("should require at least one of each floor event over the 20 seeds", () => {
    // Act
    const floors = TRAFFIC_RUN_FLOORS.map((floor) => [floor.id, floor.minimum]);

    // Assert
    expect(floors).toEqual([
      ["witchpointArrivals", 1],
      ["stationTrafficLaunches", 1],
      ["planetLaunches", 1],
      ["shipsDestroyed", 1],
      ["thinksPerLivedPriorityShip", 1],
    ]);
  });
});

describe("COMPARISON_SYSTEMS", () => {
  it("should compare Qudira and Teanrebi over at least 20 runs of 300 game seconds", () => {
    // Act
    const systems = COMPARISON_SYSTEMS.map((system) => system.systemId);

    // Assert
    expect(systems).toEqual(["g0-s116", "g0-s18"]);
    expect(MIN_RUNS_PER_SYSTEM).toBe(20);
    expect(T_END_SECONDS).toBe(300);
  });

  it.each(COMPARISON_SYSTEMS.map((system) => [system.name, system] as const))(
    "should name %s with its committed government",
    (_name, system) => {
      // Act
      const record = systemRecord(system.systemId);

      // Assert
      expect(record).toMatchObject({
        name: system.name,
        government: system.government,
      });
    },
  );
});

describe("ratesAgree", () => {
  it("should accept a rate within 1e-12 relative of Oolite's", () => {
    // Assert
    expect(ratesAgree(0.3 * (1 + 5e-13), 0.3)).toBe(true);
  });

  it("should refuse a rate 1e-11 relative away from Oolite's", () => {
    // Assert
    expect(ratesAgree(0.3 * (1 + 1e-11), 0.3)).toBe(false);
  });

  it("should accept two zero rates", () => {
    // Assert
    expect(ratesAgree(0, 0)).toBe(true);
  });

  it("should accept an infinite rate only against the same infinity", () => {
    // Assert
    expect(ratesAgree(Infinity, Infinity)).toBe(true);
    expect(ratesAgree(0, Infinity)).toBe(false);
    expect(ratesAgree(-Infinity, Infinity)).toBe(false);
  });

  it("should refuse NaN on either side", () => {
    // Assert
    expect(ratesAgree(Number.NaN, Number.NaN)).toBe(false);
    expect(ratesAgree(Number.NaN, 0.5)).toBe(false);
  });
});

describe("T1_EXCEPTIONS", () => {
  it("should compare the isolated system's outgoing smuggler rate as the pair +Infinity and 0 (D-03)", () => {
    // Act
    const smugglers = T1_EXCEPTIONS.find(
      (exception) => exception.rate.key === "traderSmugglers",
    );

    // Assert
    expect(smugglers).toMatchObject({
      kind: "pair",
      rate: { direction: "outgoing", key: "traderSmugglers" },
      systemIds: ["g7-s162"],
      oolite: Infinity,
      wegolite: 0,
    });
  });

  it("should record every system's outgoing assassin rate without comparing it", () => {
    // Act
    const assassins = T1_EXCEPTIONS.find(
      (exception) => exception.rate.key === "assassins",
    );

    // Assert
    expect(assassins).toMatchObject({
      kind: "recordedNotCompared",
      rate: { direction: "outgoing", key: "assassins" },
      systemIds: "all",
    });
  });

  it("should name no other exception", () => {
    // Assert
    expect(T1_EXCEPTIONS).toHaveLength(2);
  });
});

describe("summarise", () => {
  it("should give the mean and the sample standard deviation", () => {
    // Act
    const summary = summarise([2, 4, 4, 4, 5, 5, 7, 9]);

    // Assert
    expect(summary.mean).toBe(5);
    expect(summary.sd).toBeCloseTo(Math.sqrt(32 / 7), 12);
    expect(summary.n).toBe(8);
  });

  it("should refuse a sample of one", () => {
    // Assert
    expect(() => summarise([3])).toThrow();
  });
});

describe("compositionWithinBound", () => {
  it("should accept a difference of exactly 2 standard errors plus one ship", () => {
    // Arrange: 8^2 / 32 + 8^2 / 32 = 4, so the bound is 2 * 2 + 1 = 5 ships.
    const oolite = { mean: 10, sd: 8, n: 32 };
    const wegolite = { mean: 15, sd: 8, n: 32 };

    // Act
    const within = compositionWithinBound(wegolite, oolite);

    // Assert
    expect(within).toBe(true);
  });

  it("should refuse one ship more than the bound", () => {
    // Arrange
    const oolite = { mean: 10, sd: 8, n: 32 };
    const wegolite = { mean: 16, sd: 8, n: 32 };

    // Act
    const within = compositionWithinBound(wegolite, oolite);

    // Assert
    expect(within).toBe(false);
  });

  it("should judge a difference below the mean as above it", () => {
    // Arrange
    const oolite = { mean: 16, sd: 8, n: 32 };
    const wegolite = { mean: 10, sd: 8, n: 32 };

    // Act
    const within = compositionWithinBound(wegolite, oolite);

    // Assert
    expect(within).toBe(false);
  });
});

describe("poissonCountsAgree", () => {
  it("should accept 20 and 22 firings at equal exposure", () => {
    // Assert: two-sided p = 0.878.
    expect(poissonCountsAgree(counted(20, 100), counted(22, 100))).toBe(true);
  });

  it("should refuse 0 and 40 firings at equal exposure", () => {
    // Assert: two-sided p = 1.8e-12.
    expect(poissonCountsAgree(counted(0, 100), counted(40, 100))).toBe(false);
  });

  it("should refuse 30 and 12 firings at equal exposure, just under alpha", () => {
    // Assert: two-sided p = 0.0079 < 0.01.
    expect(poissonCountsAgree(counted(30, 100), counted(12, 100))).toBe(false);
    expect(poissonCountsAgree(counted(12, 100), counted(30, 100))).toBe(false);
  });

  it("should weigh the counts by their exposures", () => {
    // Assert: 40 over twice the exposure of 20 is the same rate.
    expect(poissonCountsAgree(counted(40, 200), counted(20, 100))).toBe(true);
  });

  it("should accept two empty counts", () => {
    // Assert
    expect(poissonCountsAgree(counted(0, 100), counted(0, 100))).toBe(true);
  });
});

describe("poissonInterval", () => {
  it("should give the central 99 % interval of a mean of 20", () => {
    // Assert: P(X <= 9) = 0.004995 < 0.005 <= P(X <= 10) = 0.0108, and
    // P(X <= 31) = 0.9919 < 0.995 <= P(X <= 32) = 0.9953.
    expect(poissonInterval(20)).toEqual([10, 32]);
  });

  it("should allow only zero for a mean of zero", () => {
    // Assert
    expect(poissonInterval(0)).toEqual([0, 0]);
  });
});

describe("behaviourFractionsAgree", () => {
  it("should accept bucket fractions that differ by exactly 0.25", () => {
    // Arrange: attacking 0.5 against 0.25.
    const wegolite = { attacking: 10, boundForStation: 10 };
    const oolite = { attacking: 5, boundForStation: 15 };

    // Act
    const verdict = behaviourFractionsAgree(wegolite, oolite);

    // Assert
    expect(verdict).toBe("agree");
  });

  it("should refuse bucket fractions that differ by more than 0.25", () => {
    // Arrange: attacking 0.5 against 0.2.
    const wegolite = { attacking: 10, boundForStation: 10 };
    const oolite = { attacking: 4, boundForStation: 16 };

    // Act
    const verdict = behaviourFractionsAgree(wegolite, oolite);

    // Assert
    expect(verdict).toBe("differ");
  });

  it("should leave a class with fewer than 20 ships on a side unjudged", () => {
    // Arrange
    const wegolite = { attacking: 19 };
    const oolite = { other: 40 };

    // Act
    const verdict = behaviourFractionsAgree(wegolite, oolite);

    // Assert
    expect(verdict).toBe("unjudged");
  });
});

describe("proportionsAgree", () => {
  it("should accept equal proportions", () => {
    // Assert
    expect(proportionsAgree(tried(10, 20), tried(10, 20))).toBe(true);
  });

  it("should accept 10 of 20 against 6 of 20", () => {
    // Assert: pooled p = 0.4, z = 0.2 / sqrt(0.24 * 0.1) = 1.29.
    expect(proportionsAgree(tried(10, 20), tried(6, 20))).toBe(true);
  });

  it("should refuse 0 of 20 against 20 of 20", () => {
    // Assert: pooled p = 0.5, z = 1 / sqrt(0.25 * 0.1) = 6.32.
    expect(proportionsAgree(tried(0, 20), tried(20, 20))).toBe(false);
  });

  it("should refuse 15 of 20 against 5 of 20", () => {
    // Assert: pooled p = 0.5, z = 0.5 / sqrt(0.25 * 0.1) = 3.16 > 2.576.
    expect(proportionsAgree(tried(15, 20), tried(5, 20))).toBe(false);
  });
});

describe("countedRole", () => {
  it.each<[string, CensusShip, string | undefined]>([
    ["a trader", ship("trader", undefined), "trader"],
    ["a pirate wingman", ship("pirate", "pirate"), "pirate"],
    ["a light hunter wingman", ship("hunter", "hunter"), "hunter"],
    ["a light hunter leader", ship("hunter", "hunter"), "hunter"],
    [
      "a wingman of a medium hunter",
      ship("hunter", "hunter-medium"),
      undefined,
    ],
    ["a wingman of a heavy hunter", ship("hunter", "hunter-heavy"), undefined],
    ["a heavy hunter leader", ship("hunter-heavy", "hunter-heavy"), undefined],
    ["an asteroid variant", ship("asteroid-alternative", undefined), undefined],
    ["a witchpoint buoy", ship("buoy-witchpoint", undefined), undefined],
    ["a light assassin", ship("assassin-light", undefined), undefined],
    ["a pirate rock hermit", ship("rockhermit-pirate", undefined), undefined],
    [
      "a Thargoid mothership",
      ship("thargoid-mothership", undefined),
      undefined,
    ],
    ["a shuttle", ship("shuttle", undefined), undefined],
    ["a scavenger", ship("scavenger", undefined), undefined],
    ["a miner", ship("miner", undefined), undefined],
    ["a cargo pod", ship("cargopod", undefined), undefined],
    ["a missile", ship("EQ_MISSILE", undefined), undefined],
    ["a hardened missile", ship("EQ_HARDENED_MISSILE", undefined), undefined],
    ["an escape capsule", ship("escape-capsule", undefined), undefined],
    ["a wreckage chunk", ship("oolite-wreckage-chunk", undefined), undefined],
    ["a police wingman", ship("wingman", "police"), "wingman"],
  ])("should count %s as %s", (_label, census, expected) => {
    // Act
    const role = countedRole(census);

    // Assert
    expect(role).toBe(expected);
  });

  it("should exclude the player and the stations by kind", () => {
    // Assert
    expect(
      countedRole({
        kind: "player",
        primaryRole: "trader",
        leaderRole: undefined,
      }),
    ).toBeUndefined();
    expect(
      countedRole({
        kind: "station",
        primaryRole: "trader",
        leaderRole: undefined,
      }),
    ).toBeUndefined();
  });
});

describe("classifySoakReading", () => {
  it("should stop for the owner on a starvation window longer than 120 s", () => {
    // Act
    const outcome = classifySoakReading(
      reading({ longestStarvationSeconds: 121 }),
    );

    // Assert
    expect(outcome).toEqual({ kind: "stop", reasons: ["starvation"] });
  });

  it("should stop for the owner on a peak of 200 live entities", () => {
    // Act
    const outcome = classifySoakReading(reading({ peakLiveEntities: 200 }));

    // Assert
    expect(outcome).toEqual({ kind: "stop", reasons: ["peak"] });
  });

  it("should stop for the owner on a p99 stepSim over 8.3 ms", () => {
    // Act
    const outcome = classifySoakReading(
      reading({ timing: { kind: "valid", stepP99Ms: 8.4, frameP95Ms: 10 } }),
    );

    // Assert
    expect(outcome).toEqual({ kind: "stop", reasons: ["cost"] });
  });

  it("should commit the limit when no rule fires", () => {
    // Act
    const outcome = classifySoakReading(reading({}));

    // Assert
    expect(outcome).toEqual({ kind: "commit" });
  });

  it("should commit at the edges: a 120 s window, half the gates skipped, a peak of 199, 8.3 ms and 16.7 ms", () => {
    // Act
    const outcome = classifySoakReading(
      reading({
        longestStarvationSeconds: 120,
        firingGates: 100,
        ceilingSkippedGates: 50,
        peakLiveEntities: 199,
        timing: { kind: "valid", stepP99Ms: 8.3, frameP95Ms: 16.7 },
      }),
    );

    // Assert
    expect(outcome).toEqual({ kind: "commit" });
  });

  it("should stop for starvation when more than half the firing gates were ceiling-skipped", () => {
    // Act
    const outcome = classifySoakReading(
      reading({ firingGates: 100, ceilingSkippedGates: 51 }),
    );

    // Assert
    expect(outcome).toEqual({ kind: "stop", reasons: ["starvation"] });
  });

  it("should stop for cost on a frame p95 over 16.7 ms", () => {
    // Act
    const outcome = classifySoakReading(
      reading({ timing: { kind: "valid", stepP99Ms: 2, frameP95Ms: 16.8 } }),
    );

    // Assert
    expect(outcome).toEqual({ kind: "stop", reasons: ["cost"] });
  });

  it("should retake a void timing reading rather than fire or clear a rule", () => {
    // Act
    const outcome = classifySoakReading(
      reading({ peakLiveEntities: 250, timing: { kind: "void" } }),
    );

    // Assert
    expect(outcome).toEqual({ kind: "retake" });
  });

  it("should judge the worst-load reading by the peak and cost rules only", () => {
    // Act
    const starved = classifyWorstLoadReading(
      reading({ longestStarvationSeconds: 600 }),
    );
    const peaked = classifyWorstLoadReading(
      reading({ longestStarvationSeconds: 600, peakLiveEntities: 210 }),
    );

    // Assert
    expect(starved).toEqual({ kind: "commit" });
    expect(peaked).toEqual({ kind: "stop", reasons: ["peak"] });
  });
});

describe("the soak's world and restated constants", () => {
  it("should soak Onisqu at epoch 13 and read the census peak as a labelled extra", () => {
    // Assert
    expect(SOAK_WORLD).toMatchObject({ systemId: "g0-s219", epoch: 13 });
    expect(systemRecord(SOAK_WORLD.systemId)).toMatchObject({
      name: SOAK_WORLD.name,
      government: 0,
    });
    expect(WORST_LOAD_WORLD).toMatchObject({
      systemId: "g0-s166",
      epoch: 2,
      label: "worst load, not an anarchy",
    });
    expect(systemRecord(WORST_LOAD_WORLD.systemId)).toMatchObject({
      name: WORST_LOAD_WORLD.name,
      government: 2,
    });
  });

  it("should fly 60 simulated minutes per run", () => {
    // Assert
    expect(SOAK_STEPS).toBe(60 * 60 * TICKS_PER_SECOND);
  });

  it("should restate the frozen soak's raise rule and budget", () => {
    // Arrange
    const frozenSoak = readFileSync(
      join(process.cwd(), "tests/measure/soak.measure.ts"),
      "utf8",
    );

    // Act
    const peak = constantIn(frozenSoak, "RAISE_PEAK_ENTITIES");
    const budget = constantIn(frozenSoak, "STEP_P99_BUDGET_MS");

    // Assert
    expect(RAISE_PEAK_ENTITIES).toBe(peak);
    expect(STEP_P99_BUDGET_MS).toBe(budget);
  });

  it("should commit the initial populator's limit when no rule fires", () => {
    // Assert
    expect(COMMITTED_REPOPULATION_ENTITY_LIMIT).toBe(POPULATION_ENTITY_LIMIT);
  });
});

// Helpers

/** A system id `g<galaxy>-s<system>` parsed, or undefined. */
function parseSystemId(
  systemId: string,
): { galaxy: number; system: number } | undefined {
  const match = /^g([0-7])-s(\d{1,3})$/.exec(systemId);
  if (match === null) return undefined;
  const galaxy = Number(match[1]);
  const system = Number(match[2]);
  return system <= 255 ? { galaxy, system } : undefined;
}

/** The committed galaxy-0 record of a system. */
function systemRecord(systemId: string): unknown {
  return galaxy0().find((entry) => entry.id === systemId);
}

/** A Poisson count over an exposure. */
function counted(
  count: number,
  exposure: number,
): { count: number; exposure: number } {
  return { count, exposure };
}

/** Successes out of trials. */
function tried(
  successes: number,
  trials: number,
): { successes: number; trials: number } {
  return { successes, trials };
}

/** A census ship of the ship kind. */
function ship(primaryRole: string, leaderRole: string | undefined): CensusShip {
  return { kind: "ship", primaryRole, leaderRole };
}

/** A soak reading that fires no rule, with the given fields changed. */
function reading(changes: Partial<SoakReading>): SoakReading {
  return {
    peakLiveEntities: 150,
    longestStarvationSeconds: 0,
    firingGates: 100,
    ceilingSkippedGates: 0,
    timing: { kind: "valid", stepP99Ms: 2, frameP95Ms: 10 },
    ...changes,
  };
}

/** The numeric value of `const NAME = <number>;` in a source text. */
function constantIn(source: string, name: string): number {
  const match = new RegExp(`^const ${name} = ([0-9_.]+);$`, "m").exec(source);
  if (match?.[1] === undefined) {
    throw new Error(`cannot find const ${name} in the frozen soak`);
  }
  return Number(match[1].replaceAll("_", ""));
}
