// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The patrol waypoint generators against the oracle (Phase 23.1 plan
 * 23.1-11). The fixtures record no eval of a generator itself: Oolite runs
 * it inside `configurationSetWaypoint` (`:4693-4701`), so every recorded
 * `configurationSetWaypoint` eval of a patrol fixture is replayed through the
 * generator the interceptor's script chose (`oolite-pirateInterceptorAI.js`:
 * `waypointsStationPatrol` for a `pirate-aegis-raider`, else
 * `waypointsSpacelanePatrol`) and compared with the eval's draws, its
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
} from "../../../../src/sim/ai/priority/waypoints.js";
import type { WaypointGeneratorName } from "../../../../src/sim/ai/priority/waypoints.js";
import type { AiComponent, AiContext } from "../../../../src/sim/ai/types.js";
import { NO_ENTITY } from "../../../../src/sim/world/ids.js";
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

/** The patrol fixtures and the generator each interceptor's script set. */
const PATROLS: readonly (readonly [string, WaypointGeneratorName, number])[] = [
  ["pirate/interceptor-spacelane-patrol", "spacelanePatrol", 6],
  ["pirate/interceptor-patrol-over", "spacelanePatrol", 1],
  ["pirate/interceptor-station-patrol", "stationPatrol", 1],
];

describe("setWaypointGenerator and getWaypointGenerator", () => {
  it("should store each generator by name and return it", () => {
    for (const name of ["spacelanePatrol", "stationPatrol"] as const) {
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
    setWaypointGenerator(ctx, "witchpointPatrol" as WaypointGeneratorName);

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
