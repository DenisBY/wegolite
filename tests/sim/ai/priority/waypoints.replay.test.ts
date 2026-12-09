// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The patrol waypoint generators against the oracle (Phase 23.1 plan
 * 23.1-11). The fixtures record no eval of a generator itself: Oolite runs
 * it inside `configurationSetWaypoint` (`:4693-4701`), so every recorded
 * `configurationSetWaypoint` eval of a patrol fixture is replayed through the
 * generator the ship's script chose (`oolite-pirateInterceptorAI.js`:
 * `waypointsStationPatrol` for a `pirate-aegis-raider`, else
 * `waypointsSpacelanePatrol`; `oolite-policeAI.js:45-48`:
 * `waypointsWitchpointPatrol` for a `police-witchpoint-patrol`) and compared with the eval's draws, its
 * `oolite_waypoint` and `oolite_waypointRange` writes, and the cache entries
 * the walk's next behaviour eval found. The destination sets are the
 * configuration's (`./configurations-pirate.replay.test.ts`).
 *
 * The replay runs in Wegolite's frame and compares positions in Oolite's
 * (`./pirate-replay.ts`), so a port that confuses the frames fails.
 */

import { describe, expect, it } from "vitest";

import { createPriorityAi } from "../../../../src/sim/ai/priority.js";
import {
  readSlot,
  writeConstructorState,
} from "../../../../src/sim/ai/priority/state.js";
import {
  WAYPOINT_GENERATORS,
  getWaypointGenerator,
  setWaypointGenerator,
  waypointsSpacelanePatrol,
  waypointsStationPatrol,
  waypointsWitchpointPatrol,
} from "../../../../src/sim/ai/priority/waypoints.js";
import type { WaypointGeneratorName } from "../../../../src/sim/ai/priority/waypoints.js";
import type { AiComponent, AiContext } from "../../../../src/sim/ai/types.js";
import { vec } from "../../../../src/sim/math.js";
import type { Vec3 } from "../../../../src/sim/math.js";
import { NO_ENTITY } from "../../../../src/sim/world/ids.js";
import type { WorldView } from "../../../../src/sim/world/view.js";
import type { AiFixture } from "../../../oracles/ai/schema.js";
import {
  cacheWrites,
  evalsOf,
  expectedAfter,
  nextBehaviourEval,
  parametersOf,
  recordedCache,
} from "./eval-replay.js";
import type { IndexedEval, OoliteValue } from "./eval-replay.js";
import { pirateState, replayPirate } from "./pirate-replay.js";
import { loadAiFixture } from "./replay.js";

/** The patrol fixtures and the generator each ship's script set. */
const PATROLS: readonly (readonly [string, WaypointGeneratorName, number])[] = [
  ["pirate/interceptor-spacelane-patrol", "spacelanePatrol", 6],
  ["pirate/interceptor-patrol-over", "spacelanePatrol", 1],
  ["pirate/interceptor-station-patrol", "stationPatrol", 1],
  ["police/witchpoint-patrol", "witchpointPatrol", 6],
];

describe("setWaypointGenerator and getWaypointGenerator", () => {
  it("should store each generator by name and return it", () => {
    for (const name of [
      "spacelanePatrol",
      "stationPatrol",
      "witchpointPatrol",
    ] as const) {
      // Arrange
      const ctx = startedContext();

      // Act
      setWaypointGenerator(ctx, name);

      // Assert
      expect(readSlot(ctx.ai.params, "wpgen")).toBe(name);
      expect(getWaypointGenerator(ctx)).toBe(name);
    }
  });

  it("should unset the generator for null", () => {
    // Arrange
    const ctx = startedContext();
    setWaypointGenerator(ctx, "stationPatrol");

    // Act
    setWaypointGenerator(ctx, null);

    // Assert
    expect(getWaypointGenerator(ctx)).toBeNull();
    expect(readSlot(ctx.ai.params, "wpgen")).toBeNull();
  });

  it("should refuse a name outside the closed set and keep the stored one", () => {
    // Arrange
    const ctx = startedContext();
    setWaypointGenerator(ctx, "spacelanePatrol");

    // Act
    setWaypointGenerator(ctx, "assassinPatrol" as WaypointGeneratorName);

    // Assert
    expect(getWaypointGenerator(ctx)).toBe("spacelanePatrol");
  });

  it("should read an unknown stored name as no generator", () => {
    // Arrange
    const ctx = startedContext();
    ctx.ai.params["wpgen"] = "toString";

    // Act / Assert
    expect(getWaypointGenerator(ctx)).toBeNull();
  });

  it("should name each generator in the closed table", () => {
    // Act / Assert
    expect(WAYPOINT_GENERATORS).toEqual({
      spacelanePatrol: waypointsSpacelanePatrol,
      stationPatrol: waypointsStationPatrol,
      witchpointPatrol: waypointsWitchpointPatrol,
    });
    expect(Object.isFrozen(WAYPOINT_GENERATORS)).toBe(true);
  });
});

describe("the patrol generators over the patrol fixtures", () => {
  it.each(PATROLS)(
    "should reproduce every recorded configurationSetWaypoint of %s through %s (at least %i)",
    (id, name, atLeast) => {
      // Arrange
      const fixture = loadAiFixture(id);
      const evals = evalsOf(fixture, "configurationSetWaypoint");

      // Act
      const found = evals.flatMap((at) =>
        differences(fixture, at, WAYPOINT_GENERATORS[name]),
      );

      // Assert
      expect(found).toEqual([]);
      expect(evals.length).toBeGreaterThanOrEqual(atLeast);
    },
  );
});

describe("waypointsSpacelanePatrol (:6477-6574)", () => {
  const fixture = loadAiFixture("pirate/interceptor-spacelane-patrol");
  const at = firstEval(fixture);

  it("should head for the witchpoint, 7500 m, without a draw in a system with no sun", () => {
    // Act
    const run = replayPirate(fixture, at, waypointsSpacelanePatrol, {
      wrapView: (view) => ({ ...view, sun: () => NO_ENTITY }),
    });

    // Assert
    expect(run.draws).toEqual([]);
    expect(waypointOf(run.ai)).toEqual([0, 0, 0, 7500]);
  });
});

describe("waypointsStationPatrol (:6577-6635)", () => {
  const fixture = loadAiFixture("pirate/interceptor-station-patrol");
  const at = firstEval(fixture);

  it("should head for the witchpoint, 7500 m, in a system with no station", () => {
    // Act
    const run = replayPirate(fixture, at, waypointsStationPatrol, {
      wrapView: (view) => ({ ...view, mainStation: () => NO_ENTITY }),
    });

    // Assert
    expect(waypointOf(run.ai)).toEqual([0, 0, 0, 7500]);
  });

  it("should take the next point of the square when the ship is within 500 m of one", () => {
    // Arrange: the ship moved onto the first point (Oolite's (0, 0, 25000)).
    const options = {
      wrapView: (view: AiContext["view"]) => ({
        ...view,
        body: (id: number) => {
          const body = view.body(id);
          return id === at.entry.ship && body !== undefined
            ? { ...body, position: { x: 100, y: 0, z: -25000 } }
            : body;
        },
      }),
      arrange: (ai: AiComponent) => {
        Reflect.deleteProperty(ai.params, "__cache");
      },
    };

    // Act
    const run = replayPirate(fixture, at, waypointsStationPatrol, options);

    // Assert: the second point, y = z cross x, 25 km below the station.
    const [x = 0, y = 0, z = 0, range] = waypointOf(run.ai) ?? [];
    expect([Math.round(x), Math.round(y), Math.round(z), range]).toEqual([
      0, -25000, 0, 100,
    ]);
  });
});

describe("waypointsWitchpointPatrol (:6637-6668)", () => {
  const fixture = loadAiFixture("police/witchpoint-patrol");
  const at = firstEval(fixture);

  /** The run of a ship at `position` (Wegolite's frame) after `travelled` metres. */
  const patrolFrom = (
    position: Vec3,
    travelled = 0,
    wrapView: (view: WorldView) => WorldView = (view) => view,
  ) =>
    replayPirate(fixture, at, waypointsWitchpointPatrol, {
      wrapView: (view) => ({
        ...wrapView(view),
        body: (id) => {
          const body = view.body(id);
          return id === at.entry.ship && body !== undefined
            ? { ...body, position }
            : body;
        },
        distanceTravelled: () => travelled,
      }),
      arrange: (ai) => {
        Reflect.deleteProperty(ai.params, "__cache");
      },
    });

  // Oolite's points are (15000, 0, 5000), (0, 15000, -5000), (-15000, 0, 5000)
  // and (0, -15000, -5000); Wegolite's z has the other sign.
  it.each([
    ["away from every point", vec(0, 0, 0), [15000, 0, -5000, 100]],
    ["at the first point", vec(15000, 0, -5000), [0, 15000, 5000, 100]],
    ["at the second point", vec(0, 15000, 5000), [-15000, 0, -5000, 100]],
    ["at the third point", vec(-15000, 0, -5000), [0, -15000, 5000, 100]],
    ["at the fourth point", vec(0, -15000, 5000), [15000, 0, -5000, 100]],
    ["499 m from the first", vec(15499, 0, -5000), [0, 15000, 5000, 100]],
    ["500 m from the first", vec(15500, 0, -5000), [15000, 0, -5000, 100]],
  ])(
    "should send a ship %s to the right point",
    (_name, position, waypoint) => {
      // Act
      const run = patrolFrom(position);

      // Assert
      expect(waypointOf(run.ai)).toEqual(waypoint);
      expect(run.draws).toEqual([]);
    },
  );

  it("should send a ship home to the main station once it flew more than the planet's z and 200 km", () => {
    // Arrange: Oolite's z of the planet is the fixture's.
    const limit = (fixture.facts.planet?.position[2] ?? NaN) + 200000;
    const station = fixture.facts.stations.find((s) => s.isMainStation);
    const [x = NaN, y = NaN, z = NaN] = station?.position ?? [];

    // Act / Assert
    expect(waypointOf(patrolFrom(vec(0, 0, 0), limit).ai)).toEqual([
      15000, 0, -5000, 100,
    ]);
    expect(
      waypointOf(patrolFrom(vec(0, 0, 0), limit + 1).ai)?.map((n) => n + 0),
    ).toEqual([x, y, 0 - z, 10000]);
  });

  it("should patrol on in a system with no planet", () => {
    // Act
    const run = patrolFrom(vec(0, 0, 0), 1e9, (view) => ({
      ...view,
      mainPlanet: () => NO_ENTITY,
    }));

    // Assert
    expect(waypointOf(run.ai)).toEqual([15000, 0, -5000, 100]);
  });
});

// Helpers

/** A started priority component on a context that reads nothing else. */
function startedContext(): AiContext {
  const ai = createPriorityAi("trader", 0);
  writeConstructorState(ai, 7200);
  const forbidden = new Proxy(
    {},
    {
      get(_target, member): never {
        throw new Error(`unexpected member ${String(member)}`);
      },
    },
  );
  return {
    self: 101,
    view: forbidden as AiContext["view"],
    ctl: forbidden as AiContext["ctl"],
    ai,
    random: () => {
      throw new Error("unexpected draw");
    },
  };
}

/** The stored `[x, y, z, range]` waypoint. */
function waypointOf(ai: AiComponent): readonly number[] | null {
  return readSlot(ai.params, "wpcur");
}

/** The fixture's first `configurationSetWaypoint` eval. */
function firstEval(fixture: AiFixture): IndexedEval {
  const at = evalsOf(fixture, "configurationSetWaypoint")[0];
  if (at === undefined) throw new Error(`${fixture.scenario.id}: no eval`);
  return at;
}

/** What differs between one replayed generator run and the oracle's record. */
function differences(
  fixture: AiFixture,
  at: IndexedEval,
  generator: (ctx: AiContext) => void,
): string[] {
  const { entry } = at;
  const where = `${fixture.scenario.id} ship ${String(entry.ship)} tick ${String(entry.tick)}`;
  const run = replayPirate(fixture, at, generator);
  const after = pirateState(run.ai);
  const out: string[] = [];
  const compare = (what: string, got: unknown, want: unknown): void => {
    if (JSON.stringify(got) !== JSON.stringify(want)) {
      out.push(
        `${where}: ${what} ${JSON.stringify(got)} != ${JSON.stringify(want)}`,
      );
    }
  };
  compare("draws", run.draws, entry.draws);
  compare(
    "parameters",
    parametersOf(after),
    parametersOf(expectedAfter(run.pirateBefore, entry)),
  );
  const later = nextBehaviourEval(fixture, at);
  if (later !== undefined) {
    const writes: Record<string, OoliteValue> = cacheWrites(
      run.pirateBefore,
      after,
    );
    compare("cache", writes, recordedCache(later, Object.keys(writes)));
  }
  return out;
}
