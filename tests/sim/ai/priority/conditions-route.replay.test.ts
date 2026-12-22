// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The route, station, witchspace and cargo conditions against the oracle
 * (Phase 23 plan 23-14): every recorded `eval` of a ported condition is
 * replayed from its recorded entry state (`./eval-replay.ts`) and compared
 * with the oracle's own record of it: the result, the draws, the parameter
 * writes and the cache entries the walk's next behaviour eval found. Every
 * expected value comes from the fixtures, recorded by running Oolite's
 * `oolite-priorityai.js` (pin 7437f22); none comes from running the port.
 */

import { describe, expect, it } from "vitest";

import * as route from "../../../../src/sim/ai/priority/conditions-route.js";
import { conditionCargoIsProfitableHere } from "../../../../src/sim/ai/priority/conditions-route.js";
import type { AiContext } from "../../../../src/sim/ai/types.js";
import type { WorldView } from "../../../../src/sim/world/view.js";
import type { AiFixture } from "../../../oracles/ai/schema.js";
import {
  cacheWrites,
  evalsOf,
  expectedAfter,
  loadFixtures,
  nextBehaviourEval,
  parametersOf,
  recordedCache,
  replayRecorded,
} from "./eval-replay.js";
import type { IndexedEval, ReplayOptions } from "./eval-replay.js";
import { loadAiFixture } from "./replay.js";

/** A condition under test, as the replay runs it. */
type Condition = (ctx: AiContext) => boolean;

/** What differs between one replayed eval and the oracle's record, one line per difference. */
function differences(
  fixture: AiFixture,
  at: IndexedEval,
  condition: Condition,
  options: ReplayOptions = {},
): string[] {
  const { entry } = at;
  const where = `${fixture.scenario.id} ${entry.fn} ship ${String(entry.ship)} tick ${String(entry.tick)}`;
  const run = replayRecorded(fixture, at, condition, options);
  const out: string[] = [];
  const compare = (what: string, got: unknown, want: unknown): void => {
    if (JSON.stringify(got) !== JSON.stringify(want)) {
      out.push(
        `${where}: ${what} ${JSON.stringify(got)} != ${JSON.stringify(want)}`,
      );
    }
  };
  compare("result", run.result, entry.result);
  compare("draws", run.draws, entry.draws);
  compare(
    "parameters",
    parametersOf(run.after),
    parametersOf(expectedAfter(run.before, entry)),
  );
  const later = nextBehaviourEval(fixture, at);
  if (later !== undefined) {
    const writes = cacheWrites(run.before, run.after);
    compare("cache", writes, recordedCache(later, Object.keys(writes)));
  }
  return out;
}

/** Every difference over the recorded evals of `fn` in `fixture`. */
function replayAll(
  fixture: AiFixture,
  fn: string,
  condition: Condition,
  options: ReplayOptions = {},
): { readonly compared: number; readonly differences: string[] } {
  let compared = 0;
  const found: string[] = [];
  for (const at of evalsOf(fixture, fn)) {
    compared += 1;
    found.push(...differences(fixture, at, condition, options));
  }
  return { compared, differences: found };
}

/** A view wrapper that counts the hold reads into `reads`. */
function countingHoldReads(reads: { count: number }): ReplayOptions {
  return {
    wrapView: (view: WorldView): WorldView => ({
      ...view,
      holdComposition: (id) => {
        reads.count += 1;
        return view.holdComposition(id);
      },
    }),
  };
}

/** The one recorded eval of `fn` in `fixture`'s first think (tick 61). */
function firstThinkEval(fixture: AiFixture, fn: string): IndexedEval {
  const at = evalsOf(fixture, fn).find((e) => e.entry.tick === 61);
  if (at === undefined) {
    throw new Error(`${fixture.scenario.id}: no ${fn} eval at tick 61`);
  }
  return at;
}

const PROFITABLE = "conditionCargoIsProfitableHere";
/** The recorded courier that flies to the sun and skims it (plan 30-10). */
const SUN_SKIM = "trader/sun-skim";

describe("conditionCargoIsProfitableHere (D-15, :2500-2559)", () => {
  it.each([
    ["trader/plain-boundary-low"],
    ["trader/plain-boundary-high"],
    ["trader/courier-transit"],
    ["trader/empty-hold"],
  ])(
    "should reproduce every recorded eval of %s, its result and its cache write",
    (id) => {
      // Arrange
      const fixture = loadAiFixture(id);

      // Act
      const run = replayAll(
        fixture,
        PROFITABLE,
        conditionCargoIsProfitableHere,
      );

      // Assert
      expect(run.differences).toEqual([]);
      expect(run.compared).toBeGreaterThan(0);
    },
  );

  it("should answer the plain trader's >= 0 boundary on each side as the oracle did", () => {
    // Arrange: the same trader, 11 computers and 5 food (sum -0.11) against
    // 23 computers and 10 food (sum 0.02).
    const low = loadAiFixture("trader/plain-boundary-low");
    const high = loadAiFixture("trader/plain-boundary-high");

    // Act
    const below = replayRecorded(
      low,
      firstThinkEval(low, PROFITABLE),
      conditionCargoIsProfitableHere,
    ).result;
    const above = replayRecorded(
      high,
      firstThinkEval(high, PROFITABLE),
      conditionCargoIsProfitableHere,
    ).result;

    // Assert: the oracle's answers, opposite on the two sides.
    expect(below).toBe(firstThinkEval(low, PROFITABLE).entry.result);
    expect(above).toBe(firstThinkEval(high, PROFITABLE).entry.result);
    expect([below, above]).toEqual([false, true]);
  });

  it("should read the plain trader's hold to decide", () => {
    // Arrange
    const fixture = loadAiFixture("trader/plain-boundary-high");
    const reads = { count: 0 };

    // Act
    replayRecorded(
      fixture,
      firstThinkEval(fixture, PROFITABLE),
      conditionCargoIsProfitableHere,
      countingHoldReads(reads),
    );

    // Assert: the counter sees a hold read where one is due.
    expect(reads.count).toBe(1);
  });

  it("should answer false for the courier in transit before the hold is ever read (:2503-2523)", () => {
    // Arrange
    const fixture = loadAiFixture("trader/courier-transit");
    const reads = { count: 0 };

    // Act
    const results = evalsOf(fixture, PROFITABLE).map(
      (at) =>
        replayRecorded(
          fixture,
          at,
          conditionCargoIsProfitableHere,
          countingHoldReads(reads),
        ).result,
    );

    // Assert
    expect(results).toEqual([false, false]);
    expect(reads.count).toBe(0);
  });

  it("should cache false for an empty hold without reading it (:2532-2534)", () => {
    // Arrange
    const fixture = loadAiFixture("trader/empty-hold");
    const reads = { count: 0 };
    const at = firstThinkEval(fixture, PROFITABLE);

    // Act
    const run = replayRecorded(
      fixture,
      at,
      conditionCargoIsProfitableHere,
      countingHoldReads(reads),
    );

    // Assert
    expect(run.result).toBe(false);
    expect(run.after["__ltcache.oolite_conditionCargoIsProfitableHere"]).toBe(
      false,
    );
    expect(reads.count).toBe(0);
  });
});

/** The fixture families of the trader and escort reach (plan 23-12 truths). */
const FAMILIES = ["core", "trader", "escort", "group"] as const;

/** Every ported condition by its Oolite name (`ROUTE_CONDITIONS`). */
const CONDITION_NAMES = [
  "conditionCanWitchspaceOnRoute",
  "conditionCanWitchspaceOut",
  "conditionCargoIsProfitableHere",
  "conditionFriendlyStationExists",
  "conditionFriendlyStationNearby",
  "conditionHasSelectedStation",
  "conditionHostileStationNearby",
  "conditionInInterstellarSpace",
  "conditionMainPlanetNearby",
  "conditionReadyToSunskim",
  "conditionSelectedStationNearMainPlanet",
  "conditionSelectedStationNearby",
  "conditionSunskimPossible",
  "conditionWitchspaceEntryRequested",
  "conditionWormholeNearby",
] as const;

type ConditionName = (typeof CONDITION_NAMES)[number];

/**
 * The conditions no fixture of the four families records an eval of, with
 * the reason (plan 23-25's manifest status). The sweep checks they stay
 * unreached, so a new fixture that reaches one must replay it; each has its
 * own cases below.
 */
const UNREACHED: Readonly<Partial<Record<ConditionName, string>>> = {
  conditionCanWitchspaceOut:
    "the trader template reaches it only after CanWitchspaceOnRoute fails (oolite-traderAI.js), which no recorded trader does; cases below read Oolite's lines",
  conditionMainPlanetNearby:
    "no trader or escort fixture leaves for the planet; cases below",
  conditionSelectedStationNearMainPlanet:
    "no trader or escort fixture selects a station near the planet; cases below",
  conditionInInterstellarSpace:
    "recorded by pirate fixtures only; Wegolite has no interstellar space (plan 23-25 cut row)",
  conditionWormholeNearby:
    "Wegolite has no wormhole entities in the system (plan 23-25 cut row)",
};

/** The condition registered under `name`. */
function conditionNamed(name: ConditionName): Condition {
  return (ctx) => route.ROUTE_CONDITIONS[name](ctx);
}

describe("every route condition over the trader, escort, group and core fixtures", () => {
  const fixtures = loadFixtures(FAMILIES);

  it("should register each condition under its Oolite name", () => {
    // Act / Assert
    expect(Object.keys(route.ROUTE_CONDITIONS).sort()).toEqual([
      ...CONDITION_NAMES,
    ]);
    expect(Object.isFrozen(route.ROUTE_CONDITIONS)).toBe(true);
  });

  it.each(CONDITION_NAMES.map((name) => [name]))(
    "should reproduce every recorded %s eval",
    (name) => {
      // Act
      let compared = 0;
      const found: string[] = [];
      for (const fixture of fixtures) {
        const run = replayAll(fixture, name, conditionNamed(name));
        compared += run.compared;
        found.push(...run.differences);
      }

      // Assert
      expect(found).toEqual([]);
      if (Object.hasOwn(UNREACHED, name)) {
        expect(compared).toBe(0);
      } else {
        expect(compared).toBeGreaterThan(0);
      }
    },
  );

  it("should replay both answers of the conditions whose fixtures record both", () => {
    // Arrange: the recorded answers of the conditions that can go either way.
    const answers = (fn: string): Set<boolean> =>
      new Set(
        fixtures.flatMap((fixture) =>
          evalsOf(fixture, fn).map((at) => at.entry.result === true),
        ),
      );

    // Act / Assert: the sweep above compared true and false for each.
    for (const fn of [
      "conditionCargoIsProfitableHere",
      "conditionFriendlyStationNearby",
      "conditionHasSelectedStation",
      "conditionHostileStationNearby",
      "conditionWitchspaceEntryRequested",
    ]) {
      expect([...answers(fn)].sort(), fn).toEqual([false, true]);
    }
  });
});

/** The first-think (tick 61) eval of `fn` in the fixture `id`, loaded. */
function firstThink(
  id: string,
  fn: string,
): { readonly fixture: AiFixture; readonly at: IndexedEval } {
  const fixture = loadAiFixture(id);
  return { fixture, at: firstThinkEval(fixture, fn) };
}

/** Replay `name` at the recorded entry `at` with the view wrapped by `wrap`. */
function replayWith(
  fixture: AiFixture,
  at: IndexedEval,
  name: ConditionName,
  options: ReplayOptions = {},
): boolean {
  return replayRecorded(fixture, at, conditionNamed(name), options).result;
}

describe("conditionCanWitchspaceOut (:1798-1806)", () => {
  // plain-boundary-low's trader: 7 LY of fuel, a hyperspace motor, and
  // systems 3.6 and 5.2 LY away (the third is 41.2 LY away).
  const { fixture, at } = firstThink("trader/plain-boundary-low", PROFITABLE);

  it("should find a system within the fuel's range", () => {
    expect(replayWith(fixture, at, "conditionCanWitchspaceOut")).toBe(true);
  });

  it("should find none with 3 LY of fuel, the nearest system being 3.6 LY away", () => {
    // Arrange: `ship.fuel` is the view's tenths over 10.
    const options: ReplayOptions = {
      wrapView: (view) => ({ ...view, fuel: () => 30 }),
    };

    // Act / Assert
    expect(replayWith(fixture, at, "conditionCanWitchspaceOut", options)).toBe(
      false,
    );
  });

  it("should refuse a ship without a hyperspace motor", () => {
    // Arrange
    const options: ReplayOptions = {
      wrapView: (view) => ({ ...view, hyperspaceMotor: () => false }),
    };

    // Act / Assert
    expect(replayWith(fixture, at, "conditionCanWitchspaceOut", options)).toBe(
      false,
    );
  });
});

describe("conditionCanWitchspaceOnRoute (:1783-1795)", () => {
  // courier-transit's courier: 7 LY of fuel, routed to system 12, 3.6 LY away.
  const { fixture, at } = firstThink(
    "trader/courier-transit",
    "conditionCanWitchspaceOnRoute",
  );

  it("should reach the chosen destination with enough fuel, as recorded", () => {
    expect(replayWith(fixture, at, "conditionCanWitchspaceOnRoute")).toBe(
      at.entry.result,
    );
    expect(at.entry.result).toBe(true);
  });

  it("should not reach a destination 3.6 LY away with 3.5 LY of fuel", () => {
    // Arrange
    const options: ReplayOptions = {
      wrapView: (view) => ({ ...view, fuel: () => 35 }),
    };

    // Act / Assert
    expect(
      replayWith(fixture, at, "conditionCanWitchspaceOnRoute", options),
    ).toBe(false);
  });

  it("should reach it with exactly 3.6 LY of fuel (<=)", () => {
    // Arrange
    const options: ReplayOptions = {
      wrapView: (view) => ({ ...view, fuel: () => 36 }),
    };

    // Act / Assert
    expect(
      replayWith(fixture, at, "conditionCanWitchspaceOnRoute", options),
    ).toBe(true);
  });

  it("should refuse a ship without a hyperspace motor or without a destination", () => {
    // Arrange
    const noMotor: ReplayOptions = {
      wrapView: (view) => ({ ...view, hyperspaceMotor: () => false }),
    };
    const noDestination: ReplayOptions = {
      arrange: (ai) => {
        Reflect.deleteProperty(ai.params, "ws");
      },
    };

    // Act / Assert
    expect(
      replayWith(fixture, at, "conditionCanWitchspaceOnRoute", noMotor),
    ).toBe(false);
    expect(
      replayWith(fixture, at, "conditionCanWitchspaceOnRoute", noDestination),
    ).toBe(false);
  });
});

/** A view whose main planet stands at `z` on the axis (radius 20 km), or none. */
function planetAt(z: number | null): ReplayOptions {
  return {
    wrapView: (view) => ({
      ...view,
      mainPlanet: () => (z === null ? 0 : view.mainPlanet()),
      body: (id) => {
        const body = view.body(id);
        if (z === null || body === undefined || id !== view.mainPlanet()) {
          return body;
        }
        return { ...body, position: { x: 0, y: 0, z }, radius: 20000 };
      },
    }),
  };
}

describe("conditionMainPlanetNearby (:1931-1942)", () => {
  // calm-dock's trader sits at z = -25400; the planet (radius 20 km) at
  // z = 400000, 425.4 km away, beyond four radii (80 km).
  const { fixture, at } = firstThink("trader/calm-dock", PROFITABLE);

  it("should answer false for the planet 425 km away", () => {
    expect(replayWith(fixture, at, "conditionMainPlanetNearby")).toBe(false);
  });

  it("should answer true inside four radii and false at exactly four", () => {
    expect(
      replayWith(
        fixture,
        at,
        "conditionMainPlanetNearby",
        planetAt(-25400 + 79999),
      ),
    ).toBe(true);
    expect(
      replayWith(
        fixture,
        at,
        "conditionMainPlanetNearby",
        planetAt(-25400 + 80000),
      ),
    ).toBe(false);
  });

  it("should answer false without a main planet", () => {
    expect(
      replayWith(fixture, at, "conditionMainPlanetNearby", planetAt(null)),
    ).toBe(false);
  });
});

describe("conditionSelectedStationNearMainPlanet (:1973-1985)", () => {
  // calm-dock's main station #100 at the origin; the planet 400 km away.
  const { fixture, at } = firstThink("trader/calm-dock", PROFITABLE);
  const selecting = (
    station: number,
    planet: ReplayOptions,
  ): ReplayOptions => ({
    ...planet,
    arrange: (ai) => {
      ai.params["stn"] = station;
    },
  });

  it("should answer false for the selected station 400 km from the planet", () => {
    expect(
      replayWith(
        fixture,
        at,
        "conditionSelectedStationNearMainPlanet",
        selecting(100, {}),
      ),
    ).toBe(false);
  });

  it("should answer true for a station within four planet radii of it", () => {
    expect(
      replayWith(
        fixture,
        at,
        "conditionSelectedStationNearMainPlanet",
        selecting(100, planetAt(79999)),
      ),
    ).toBe(true);
  });

  it("should answer false without a selected station or without a planet", () => {
    expect(
      replayWith(
        fixture,
        at,
        "conditionSelectedStationNearMainPlanet",
        planetAt(79999),
      ),
    ).toBe(false);
    expect(
      replayWith(
        fixture,
        at,
        "conditionSelectedStationNearMainPlanet",
        selecting(100, planetAt(null)),
      ),
    ).toBe(false);
  });
});

describe("conditionHasSelectedStation (:1879-1887)", () => {
  const { fixture, at } = firstThink("trader/calm-dock", PROFITABLE);

  it.each([
    ["a ship that is no station", 1],
    ["an id that is no longer valid", 999],
  ])("should forget %s and answer false", (_what, id) => {
    // Act
    const run = replayRecorded(
      fixture,
      at,
      conditionNamed("conditionHasSelectedStation"),
      {
        arrange: (ai) => {
          ai.params["stn"] = id;
        },
      },
    );

    // Assert
    expect(run.result).toBe(false);
    expect(run.after["oolite_selectedStation"]).toBeNull();
  });

  it("should keep a live station and answer true", () => {
    // Act
    const run = replayRecorded(
      fixture,
      at,
      conditionNamed("conditionHasSelectedStation"),
      {
        arrange: (ai) => {
          ai.params["stn"] = 100;
        },
      },
    );

    // Assert
    expect(run.result).toBe(true);
    expect(run.after["oolite_selectedStation"]).toBe(100);
  });
});

describe("the conditions Wegolite's world never satisfies (plan 23-25's cut rows)", () => {
  const fixtures = loadFixtures(["trader", "escort"]);

  it.each([
    ["conditionInInterstellarSpace"],
    ["conditionWormholeNearby"],
  ] as const)("should answer false at every recorded think: %s", (name) => {
    // Act
    const answers = fixtures.flatMap((fixture) =>
      evalsOf(fixture, PROFITABLE).map((at) => replayWith(fixture, at, name)),
    );

    // Assert
    expect(answers.length).toBeGreaterThan(0);
    expect(answers.every((answer) => !answer)).toBe(true);
  });
});

/** calm-dock's first think with its sun moved `radii` of its radii from the ship along +x; every other fact as recorded. */
function sunAt(radii: number, at: IndexedEval): ReplayOptions {
  return {
    wrapView: (view) => ({
      ...view,
      body: (id) => {
        const body = view.body(id);
        const self = view.body(at.entry.ship);
        if (body === undefined || self === undefined || id !== view.sun()) {
          return body;
        }
        const { x, y, z } = self.position;
        return { ...body, position: { x: x + radii * body.radius, y, z } };
      },
    }),
  };
}

describe("conditionReadyToSunskim (:1957-1960)", () => {
  const { fixture, at } = firstThink("trader/calm-dock", PROFITABLE);
  const ready = (options: ReplayOptions): boolean =>
    replayWith(fixture, at, "conditionReadyToSunskim", options);

  it("should say yes nearer than 1.15 sun radii and no just beyond", () => {
    expect(ready(sunAt(1.149, at))).toBe(true);
    expect(ready(sunAt(1.151, at))).toBe(false);
  });

  it("should say yes inside the sun's radius too, as Oolite's distance test does", () => {
    expect(ready(sunAt(0.5, at))).toBe(true);
  });

  it("should say no in a system without a sun", () => {
    const noSun: ReplayOptions = {
      wrapView: (view) => ({ ...view, sun: () => 0 }),
    };
    expect(ready(noSun)).toBe(false);
  });

  it("should say no at every recorded think far from the sun", () => {
    // Act
    const answers = loadFixtures(["trader", "escort"])
      .filter((recorded) => recorded.scenario.id !== SUN_SKIM)
      .flatMap((recorded) =>
        evalsOf(recorded, PROFITABLE).map((think) =>
          replayWith(recorded, think, "conditionReadyToSunskim"),
        ),
      );

    // Assert
    expect(answers.length).toBeGreaterThan(0);
    expect(answers.every((answer) => !answer)).toBe(true);
  });

  it("should say no to the recorded courier at the station and yes at each think after its move within 1.15 radii (plan 30-10)", () => {
    // Arrange
    const recorded = loadAiFixture(SUN_SKIM);

    // Act
    const answers = evalsOf(recorded, PROFITABLE).map((think) =>
      replayWith(recorded, think, "conditionReadyToSunskim"),
    );

    // Assert
    expect(answers).toEqual([false, true, true, true]);
  });
});

/** calm-dock's first think with the sun-skim facts the case names; every other fact as recorded. */
function skimFacts(facts: {
  readonly fuel?: number;
  readonly scoop?: boolean;
  readonly insulation?: number;
  readonly maxSpeed?: number;
  readonly sun?: boolean;
}): ReplayOptions {
  return {
    wrapView: (view) => ({
      ...view,
      sun: () => (facts.sun === false ? 0 : view.sun()),
      fuel: () => facts.fuel ?? 20,
      equipment: (id, key) =>
        key === "EQ_FUEL_SCOOPS"
          ? (facts.scoop ?? true)
          : view.equipment(id, key),
      heatInsulation: () => facts.insulation ?? 6,
      ship: (id) => {
        const ship = view.ship(id);
        return ship === undefined
          ? undefined
          : { ...ship, maxSpeed: facts.maxSpeed ?? 250 };
      },
    }),
  };
}

describe("conditionSunskimPossible (:1998-2006)", () => {
  // calm-dock's trader beside a sun; the base case: 2 LY of fuel, a fuel
  // scoop, insulation 6 and a top speed of 250 m/s (1000 / 250 = 4).
  const { fixture, at } = firstThink("trader/calm-dock", PROFITABLE);
  const possible = (facts: Parameters<typeof skimFacts>[0]): boolean =>
    replayWith(fixture, at, "conditionSunskimPossible", skimFacts(facts));

  it("should say yes to a courier with a scoop, too little fuel and insulation 6", () => {
    expect(possible({})).toBe(true);
  });

  it("should say yes with 69 tenths of fuel and no with 70 (fuel < 7)", () => {
    expect(possible({ fuel: 69 })).toBe(true);
    expect(possible({ fuel: 70 })).toBe(false);
  });

  it("should say no without a fuel scoop", () => {
    expect(possible({ scoop: false })).toBe(false);
  });

  it("should say no to insulation of exactly 1000 / top speed, and yes just above it", () => {
    expect(possible({ insulation: 4, maxSpeed: 250 })).toBe(false);
    expect(possible({ insulation: 4.001, maxSpeed: 250 })).toBe(true);
  });

  it("should say yes to insulation of 12 even when 1000 / top speed is larger, and no just below", () => {
    expect(possible({ insulation: 12, maxSpeed: 50 })).toBe(true);
    expect(possible({ insulation: 11.999, maxSpeed: 50 })).toBe(false);
  });

  it("should say no to a top speed of 0 with insulation 6, and yes with 12", () => {
    expect(possible({ insulation: 6, maxSpeed: 0 })).toBe(false);
    expect(possible({ insulation: 12, maxSpeed: 0 })).toBe(true);
  });

  it("should say no in a system without a sun", () => {
    expect(possible({ sun: false })).toBe(false);
  });

  it("should say no at every recorded think of a ship with the pristine insulation 1", () => {
    // Arrange: every recorded trader and escort is slower than 1000 m/s, so
    // insulation 1 never passes 1000 / top speed.
    const fixtures = loadFixtures(["trader", "escort"]);
    const seen: { insulation: number; maxSpeed: number; answer: boolean }[] =
      [];
    const watched: Condition = (ctx) => {
      const answer = route.conditionSunskimPossible(ctx);
      seen.push({
        insulation: ctx.view.heatInsulation(ctx.self),
        maxSpeed: ctx.view.ship(ctx.self)?.maxSpeed ?? 0,
        answer,
      });
      return answer;
    };

    // Act
    for (const fixture of fixtures) {
      for (const think of evalsOf(fixture, PROFITABLE)) {
        replayRecorded(fixture, think, watched);
      }
    }

    // Assert
    const pristine = seen.filter((s) => s.insulation === 1);
    expect(pristine.length).toBeGreaterThan(0);
    expect(pristine.every((s) => s.maxSpeed < 1000)).toBe(true);
    expect(pristine.every((s) => !s.answer)).toBe(true);
  });
});
