// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The cut configuration, the sun-skimming destinations and the totality of
 * every configuration (Phase 23 plan 23-16, threat T-23-32).
 *
 * One configuration of the reach needs a system Wegolite does not have: the
 * wormhole search (no wormhole entities in a system). It takes Oolite's path
 * for no candidate; plan 23-25 lists it as a cut row. The approach to the sun
 * and the course across it are ported (Phase 30, D-05, plan 30-09), and no
 * recorded fixture reaches them before plan 30-10, so their cases are here.
 *
 * Every configuration is total: over generated views (empty and full
 * scanners, a missing or dead main station, no planet or sun, empty
 * neighbourhoods and routes, any target and fuel) and arbitrary packed params
 * it never throws and addresses every control call to the actor, 200 cases
 * per configuration.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { add, cross, scale, sub } from "../../../../src/sim/math.js";
import type { Vec3 } from "../../../../src/sim/math.js";
import { CONFIGURATIONS } from "../../../../src/sim/ai/priority/configurations.js";
import { PRIORITY_PARAM_KEYS } from "../../../../src/sim/ai/priority/state.js";
import { writeConstructorState } from "../../../../src/sim/ai/priority/state.js";
import type {
  AiComponent,
  AiContext,
  ParamValue,
} from "../../../../src/sim/ai/types.js";
import type { EntityId } from "../../../../src/sim/world/ids.js";
import { randomSpatialFrom } from "../../../../src/sim/world/view-impl.js";
import type { WorldView } from "../../../../src/sim/world/view.js";
import { evalsOf, replayRecorded } from "./eval-replay.js";
import { fakeView, loadAiFixture, recordingControl } from "./replay.js";
import type { ReplayCall } from "./replay.js";

const RUNS = { numRuns: 200 };

const WORMHOLE = "configurationSetDestinationToNearestWormhole";
const SUNSKIM_START = "configurationSetDestinationToSunskimStart";
const SUNSKIM_END = "configurationSetDestinationToSunskimEnd";

describe("configurationSetDestinationToNearestWormhole (:4532-4553)", () => {
  it("should hold the ship where it is at 1 km and top speed, Oolite's answer with no wormhole", () => {
    // Arrange: calm-dock's trader at z = -25400, top speed 350.
    const { fixture, at } = calmDock();

    // Act
    const run = replayRecorded(fixture, at, configurationNamed(WORMHOLE));

    // Assert: range 0 and top speed first, then, with no hole found
    // (dist >= 1E15), its own position at 1 km.
    expect(setsOf(run.calls)).toEqual([
      "setDesiredRange 0",
      "setDesiredSpeed 350",
      "setDestination [0,0,-25400]",
      "setDesiredRange 1000",
    ]);
    expect(run.draws).toEqual([]);
  });
});

describe("configurationSetDestinationToSunskimStart (:4662-4671)", () => {
  it("should head for the sun's centre at 1.125 sun radii at cruise speed", () => {
    // Arrange: calm-dock's sun at z = -900000, radius 80 km; its trader
    // flies alone, so its cruise speed is its top speed, 350.
    const { fixture, at } = calmDock();

    // Act
    const run = replayRecorded(fixture, at, configurationNamed(SUNSKIM_START));

    // Assert
    expect(setsOf(run.calls)).toEqual([
      "setDestination [0,0,-900000]",
      "setDesiredRange 90000",
      "setDesiredSpeed 350",
    ]);
    expect(run.draws).toEqual([]);
  });

  it("should change nothing in a system without a sun", () => {
    // Arrange
    const { fixture, at } = calmDock();
    const noSun = {
      wrapView: (view: WorldView): WorldView => ({ ...view, sun: () => 0 }),
    };

    // Act
    const run = replayRecorded(
      fixture,
      at,
      configurationNamed(SUNSKIM_START),
      noSun,
    );

    // Assert
    expect(run.calls).toEqual([]);
    expect(run.draws).toEqual([]);
  });
});

describe("configurationSetDestinationToSunskimEnd (:4648-4659)", () => {
  it("should head across the sun, 2 km times the missing light years of the random vector crossed with the sun's radius, at range 0 and top speed", () => {
    // Arrange: calm-dock's trader at z = -25400 with 2 LY of fuel, its sun at
    // z = -900000; Vector3D.random() answers (0.5, 0, 0). The cross product
    // with (0, 0, 874600) is (0, -437300, 0), times 2000 x (7 - 2).
    const { fixture, at } = calmDock();
    const options = {
      wrapView: (view: WorldView): WorldView => ({
        ...view,
        fuel: () => 20,
        randomSpatial: (random: () => number) => {
          random();
          return { x: 0.5, y: 0, z: 0 };
        },
      }),
    };

    // Act
    const run = replayRecorded(
      fixture,
      at,
      configurationNamed(SUNSKIM_END),
      options,
    );

    // Assert
    expect(setsOf(run.calls)).toEqual([
      "setDestination [0,-4373000000,-25400]",
      "setDesiredRange 0",
      "setDesiredSpeed 350",
    ]);
    expect(run.draws).toHaveLength(1);
  });

  it("should change nothing and draw nothing in a system without a sun", () => {
    // Arrange
    const { fixture, at } = calmDock();
    const noSun = {
      wrapView: (view: WorldView): WorldView => ({ ...view, sun: () => 0 }),
    };

    // Act
    const run = replayRecorded(
      fixture,
      at,
      configurationNamed(SUNSKIM_END),
      noSun,
    );

    // Assert
    expect(run.calls).toEqual([]);
    expect(run.draws).toEqual([]);
  });
});

describe("every configuration's totality (T-23-32)", () => {
  it.each(Object.keys(CONFIGURATIONS).map((name) => [name]))(
    "should never throw and address every control call to the actor: %s",
    (name) => {
      fc.assert(
        fc.property(caseArb, (c) => {
          // Arrange
          const { ctx, calls } = contextOf(c);

          // Act
          configurationNamed(name)(ctx);

          // Assert
          expect(calls.every((call) => call.args[0] === c.self)).toBe(true);
        }),
        RUNS,
      );
    },
  );

  it("should always head for the sun's centre at a finite range, or change nothing without a sun: SunskimStart", () => {
    fc.assert(
      fc.property(caseArb, (c) => {
        // Arrange
        const { ctx, calls } = contextOf(c);
        const sun = c.sun ? ctx.view.body(ctx.view.sun()) : undefined;

        // Act
        configurationNamed(SUNSKIM_START)(ctx);

        // Assert
        const destinations = calls.filter((x) => x.member === "setDestination");
        if (sun === undefined) {
          expect(calls).toEqual([]);
          return;
        }
        expect(destinations.map((x) => x.args[1])).toEqual([sun.position]);
        const range = calls.find((x) => x.member === "setDesiredRange");
        expect(range?.args[1]).toBe(sun.radius * 1.125);
      }),
      RUNS,
    );
  });

  it("should always draw once and head across the sun at range 0 and top speed, or change nothing and draw nothing without a sun: SunskimEnd", () => {
    fc.assert(
      fc.property(caseArb, (c) => {
        // Arrange
        const { ctx, calls, drawn } = contextOf(c);
        const sun = c.sun ? ctx.view.body(ctx.view.sun()) : undefined;
        const self = ctx.view.body(ctx.self);
        const top = ctx.view.ship(ctx.self)?.maxSpeed;

        // Act
        configurationNamed(SUNSKIM_END)(ctx);

        // Assert
        if (sun === undefined || self === undefined) {
          expect(calls).toEqual([]);
          expect(drawn()).toBe(0);
          return;
        }
        expect(drawn()).toBe(1);
        const [destination] = calls
          .filter((x) => x.member === "setDestination")
          .map((x) => x.args[1]);
        if (!isVec3(destination)) throw new Error("no destination set");
        const radial = sub(self.position, sun.position);
        const across = sub(destination, self.position);
        // At right angles to the sun's radius, finite, and as far as the
        // generator's vector says (one draw, replayed).
        const replayed = randomSpatialFrom(() => c.draws[0] ?? 0);
        expect(destination).toEqual(
          add(
            self.position,
            scale(cross(replayed, radial), 2000 * (7 - c.fuel / 10)),
          ),
        );
        expect(Number.isFinite(across.x + across.y + across.z)).toBe(true);
        expect(calls.find((x) => x.member === "setDesiredRange")?.args[1]).toBe(
          0,
        );
        expect(calls.find((x) => x.member === "setDesiredSpeed")?.args[1]).toBe(
          top,
        );
      }),
      RUNS,
    );
  });

  it("should register the wormhole cut and both sun-skimming configurations", () => {
    expect(Object.keys(CONFIGURATIONS)).toEqual(
      expect.arrayContaining([WORMHOLE, SUNSKIM_START, SUNSKIM_END]),
    );
  });
});

// Helpers

type Configuration = (ctx: AiContext) => void;

/** The registry viewed by name, so a missing entry reads as undefined. */
const REGISTRY: Readonly<Record<string, Configuration | undefined>> =
  CONFIGURATIONS;

/** The configuration registered under `name`; throws when none is. */
function configurationNamed(name: string): Configuration {
  return (ctx) => {
    const fn = REGISTRY[name];
    if (fn === undefined) throw new Error(`${name} is not registered`);
    fn(ctx);
  };
}

/** calm-dock's first recorded think (tick 61). */
function calmDock(): {
  fixture: ReturnType<typeof loadAiFixture>;
  at: ReturnType<typeof evalsOf>[number];
} {
  const fixture = loadAiFixture("trader/calm-dock");
  const at = evalsOf(fixture, "configurationSelectRandomTradeStation")[0];
  if (at === undefined) throw new Error("calm-dock: no station choice");
  return { fixture, at };
}

/** The ship sets of a replay, in the replay test's notation. */
function setsOf(calls: readonly ReplayCall[]): string[] {
  return calls.flatMap((c) => {
    const value = c.args[1];
    if (c.member === "setDestination" && isVec3(value)) {
      return [`setDestination ${JSON.stringify([value.x, value.y, value.z])}`];
    }
    if (c.member === "setDesiredRange" || c.member === "setDesiredSpeed") {
      return [`${c.member} ${JSON.stringify(value)}`];
    }
    return [];
  });
}

/** Whether `value` is a vector the control was given. */
function isVec3(value: unknown): value is Vec3 {
  return (
    typeof value === "object" &&
    value !== null &&
    "x" in value &&
    "y" in value &&
    "z" in value &&
    typeof value.x === "number" &&
    typeof value.y === "number" &&
    typeof value.z === "number"
  );
}

/** One generated case over escort/formation's world (#1 the mother, #2 and #3 her escorts, #100 the main station). */
interface Case {
  readonly self: EntityId;
  readonly target: EntityId;
  readonly scanner: readonly EntityId[];
  readonly mainStation: EntityId;
  readonly planet: boolean;
  readonly sun: boolean;
  readonly inRange: readonly number[];
  readonly distance: number;
  readonly route: readonly number[];
  readonly fuel: number;
  readonly motor: boolean;
  readonly home: number;
  readonly destination: number;
  readonly hostile: boolean;
  readonly tree: string;
  readonly params: Record<string, ParamValue>;
  readonly draws: readonly number[];
}

/** Ids of the world, a dead one (999) and none (0). */
const idArb = fc.constantFrom<EntityId>(0, 1, 2, 3, 100, 999);
const systemArb = fc.integer({ min: -1, max: 255 });

const caseArb: fc.Arbitrary<Case> = fc.record({
  self: fc.constantFrom<EntityId>(1, 2, 3, 999),
  target: idArb,
  scanner: fc.array(idArb),
  mainStation: idArb,
  planet: fc.boolean(),
  sun: fc.boolean(),
  inRange: fc.array(systemArb),
  distance: fc.double({ min: -1, noNaN: true }),
  route: fc.array(systemArb),
  fuel: fc.nat({ max: 70 }),
  motor: fc.boolean(),
  home: systemArb,
  destination: systemArb,
  hostile: fc.boolean(),
  tree: fc.constantFrom(
    "trader",
    "trader-smuggler",
    "trader-courier",
    "escort",
    "replay",
  ),
  params: fc.dictionary(
    fc.constantFrom(...PRIORITY_PARAM_KEYS),
    fc.oneof(
      fc.anything(),
      fc.array(fc.oneof(idArb, fc.double())),
      fc.integer(),
    ),
  ) as fc.Arbitrary<Record<string, ParamValue>>,
  draws: fc.array(
    fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true }),
    { minLength: 1 },
  ),
});

const FORMATION = loadAiFixture("escort/formation");

/** The case's world: escort/formation's view with the generated facts over it. */
function viewOf(c: Case): WorldView {
  const view = fakeView(FORMATION, 61);
  return {
    ...view,
    ship: (id) => {
      const s = view.ship(id);
      return s !== undefined && id === c.self
        ? { ...s, targetId: c.target }
        : s;
    },
    scanner: () => c.scanner,
    mainStation: () => c.mainStation,
    randomSpatial: (random) => randomSpatialFrom(random),
    mainPlanet: () => (c.planet ? view.mainPlanet() : 0),
    sun: () => (c.sun ? view.sun() : 0),
    systemsInRange: () => c.inRange,
    distanceToSystem: () => c.distance,
    routeTo: () => c.route,
    fuel: () => c.fuel,
    hyperspaceMotor: () => c.motor,
    wormhole: () => undefined,
    systems: () => ({ home: c.home, destination: c.destination }),
    hasHostileTarget: () => c.hostile,
  };
}

/** A started priority component of the case's tree, the generated params written over it. */
function componentOf(c: Case): AiComponent {
  const ai: AiComponent = {
    aiKey: "priority",
    params: { tree: c.tree },
    wakeTick: 0,
    nextThinkTick: 0xffffffff,
  };
  writeConstructorState(ai, 7200);
  Object.assign(ai.params, c.params, { tree: c.tree });
  return ai;
}

/** The case's context with a control that records every call, and its draw count. */
function contextOf(c: Case): {
  readonly ctx: AiContext;
  readonly calls: readonly ReplayCall[];
  readonly drawn: () => number;
} {
  const control = recordingControl(FORMATION, { ship: 0x7ffffffe, tick: 0 });
  let next = 0;
  return {
    ctx: {
      self: c.self,
      view: viewOf(c),
      ctl: control.ctl,
      ai: componentOf(c),
      random: () => {
        const value = c.draws[next % c.draws.length] ?? 0;
        next += 1;
        return value;
      },
    },
    calls: control.calls,
    drawn: () => next,
  };
}
