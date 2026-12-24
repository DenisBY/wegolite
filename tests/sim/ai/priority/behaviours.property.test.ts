// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The totality of every behaviour and the injector speeds FleeCombat asks for
 * (Phase 23 plan 23-20, threats T-23-40 and T-23-41).
 *
 * Every registered behaviour is total: over generated views (empty and full
 * scanners, a missing or dead station, any target, course hazard, safe course
 * and wormhole), arbitrary packed params and any answer the control gives
 * (every docking message Oolite's station can give, refusals included; a jump
 * or an escort offer accepted or refused), it never throws, addresses every
 * control call to the actor, never asks the control to fire and never
 * changes the `fire` param (D-19: fire in ordinary play is CBT-19, Phase
 * 23.1). 200 cases per behaviour.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { BEHAVIOURS } from "../../../../src/sim/ai/priority/behaviours.js";
import {
  PRIORITY_PARAM_KEYS,
  setHeldWormhole,
  writeConstructorState,
  writeSlot,
} from "../../../../src/sim/ai/priority/state.js";
import type {
  AiComponent,
  AiContext,
  ParamValue,
} from "../../../../src/sim/ai/types.js";
import type { Vec3 } from "../../../../src/sim/math.js";
import type { DockingInstructions } from "../../../../src/sim/world/control.js";
import type { EntityId } from "../../../../src/sim/world/ids.js";
import type { BodyView, WorldView } from "../../../../src/sim/world/view.js";
import {
  FAKE_PLANET_ID,
  FAKE_SUN_ID,
  fakeView,
  loadAiFixture,
} from "./replay.js";
import type { ReplayCall } from "./replay.js";

const RUNS = { numRuns: 200 };

describe("every behaviour's totality (T-23-41, D-19)", () => {
  it.each(Object.keys(BEHAVIOURS).map((name) => [name]))(
    "should never throw, address every call to the actor, never fire and never write the fire param: %s",
    (name) => {
      fc.assert(
        fc.property(caseArb, (c) => {
          // Arrange
          const { ctx, calls } = contextOf(c);
          const fireBefore = JSON.stringify(ctx.ai.params["fire"] ?? null);

          // Act
          behaviourNamed(name)(ctx);

          // Assert
          expect(calls.every((call) => call.args[0] === c.self)).toBe(true);
          expect(calls.map((call) => call.member)).not.toContain("fire");
          expect(JSON.stringify(ctx.ai.params["fire"] ?? null)).toBe(
            fireBefore,
          );
        }),
        RUNS,
      );
    },
  );

  it("should register the behaviours the trader and escort trees reach by their Oolite names", () => {
    expect(Object.keys(BEHAVIOURS).sort()).toEqual([
      "behaviourApproachDestination",
      "behaviourDestroyCurrentTarget",
      "behaviourDockWithStation",
      "behaviourEnterWitchspace",
      "behaviourEscortMothership",
      "behaviourFleeCombat",
      "behaviourLeaveVicinityOfDestination",
      "behaviourLeaveVicinityOfTarget",
      "behaviourOfferToEscort",
      "behaviourPayOffPirates",
      "behaviourReconsider",
      "behaviourRejoinMothership",
      "behaviourRepelCurrentTarget",
      "behaviourSunskim",
    ]);
    expect(Object.isFrozen(BEHAVIOURS)).toBe(true);
  });
});

describe("behaviourFleeCombat's injector speeds (CBT-20, :3190, :3275)", () => {
  it("should fly from a cascade within scanner range at ten times its top speed", () => {
    // Arrange: escort #2 of escort/formation (top speed 370), a cascade 5 km away.
    const c = fleeCase();
    const { ctx, calls } = contextOf(c);
    writeSlot(ctx.ai.params, "cscd", [300, 0, -20450]);

    // Act
    behaviourNamed("behaviourFleeCombat")(ctx);

    // Assert
    expect(setsOf(calls)).toEqual([
      "setDestination [300,0,-20450]",
      "setDesiredRange 30000",
      "setDesiredSpeed 3700",
    ]);
    expect(performsOf(calls)).toEqual(["FLY_RANGE_FROM_DESTINATION"]);
  });

  it("should fly into a departed leader's wormhole at seven times its top speed", () => {
    // Arrange: escort #2 holds the wormhole its mother #1 opened 1 km away.
    const c = fleeCase();
    const at: Vec3 = { x: 300, y: 0, z: -24450 };
    const { ctx, calls } = contextOf(c, {
      wormhole: (id) =>
        id === 1
          ? { id, position: at, expiryTime: 1e6, destination: 7 }
          : undefined,
    });
    setHeldWormhole(ctx.ai, {
      ref: 1,
      destination: 7,
      expiry: 1e6,
      position: at,
    });

    // Act
    behaviourNamed("behaviourFleeCombat")(ctx);

    // Assert
    expect(setsOf(calls)).toEqual([
      "setDestination [300,0,-24450]",
      "setDesiredSpeed 2590",
    ]);
    expect(performsOf(calls)).toEqual(["FLY_RANGE_FROM_DESTINATION"]);
  });

  it("should flee to scanner range when it holds no wormhole", () => {
    // Arrange
    const c = fleeCase();
    const { ctx, calls } = contextOf(c);

    // Act
    behaviourNamed("behaviourFleeCombat")(ctx);

    // Assert
    expect(setsOf(calls)).toEqual(["setDesiredRange 25600"]);
    expect(performsOf(calls)).toEqual(["FLEE_TARGET"]);
  });
});

/**
 * The waypoint bound (review finding F2, D-24 param bound): Oolite's
 * `oolite_waypoints` grows without bound (`:2734-2789`), but the `wp` slot
 * holds at most `PARAM_ARRAY_LENGTH` (64) numbers, 21 whole waypoints. A 22nd
 * waypoint drops the oldest one; the list is never lost.
 */
describe("behaviourApproachDestination's waypoint bound (F2)", () => {
  /** A list of `count` waypoints, waypoint k at (3k+1, 3k+2, 3k+3). */
  function waypoints(count: number): number[] {
    return Array.from({ length: count * 3 }, (_, index) => index + 1);
  }

  /** Escort #2 with `held` waypoints, its course blocked by a sun 2 radii away and a safe course at (7, 8, 9). */
  function blockedRun(held: number): readonly number[] | undefined {
    const c: Case = { ...fleeCase(), hazard: FAKE_SUN_ID, safe: SAFE };
    const base = fakeView(FORMATION, 61);
    const here = base.body(2)?.position;
    if (here === undefined) throw new Error("escort #2 is not in the fixture");
    const sun: BodyView = {
      id: FAKE_SUN_ID,
      kind: "sun",
      scanClass: "CLASS_NO_DRAW",
      position: { x: here.x + 2_000, y: here.y, z: here.z },
      orientation: { w: 1, x: 0, y: 0, z: 0 },
      speed: 0,
      totalSpeed: 0,
      velocity: { x: 0, y: 0, z: 0 },
      radius: 1_000,
    };
    const { ctx } = contextOf(c, {
      body: (id) => (id === FAKE_SUN_ID ? sun : base.body(id)),
    });
    writeSlot(ctx.ai.params, "wp", waypoints(held));

    behaviourNamed("behaviourApproachDestination")(ctx);

    const after = ctx.ai.params["wp"];
    return Array.isArray(after) ? after.map(Number) : undefined;
  }

  const SAFE: Vec3 = { x: 7, y: 8, z: 9 };

  it("should keep every waypoint when the 21st is added", () => {
    expect(blockedRun(20)).toEqual([...waypoints(20), 7, 8, 9]);
  });

  it("should drop the oldest waypoint, never the list, when the 22nd is added", () => {
    expect(blockedRun(21)).toEqual([...waypoints(21).slice(3), 7, 8, 9]);
  });
});

// Helpers

type Behaviour = (ctx: AiContext) => void;

/** The registry viewed by name, so a missing entry reads as undefined. */
const REGISTRY: Readonly<Record<string, Behaviour | undefined>> = BEHAVIOURS;

/** The behaviour registered under `name`; throws when none is. */
function behaviourNamed(name: string): Behaviour {
  return (ctx) => {
    const fn = REGISTRY[name];
    if (fn === undefined) throw new Error(`${name} is not registered`);
    fn(ctx);
  };
}

/** Every docking message Oolite's station can give (`oolite-priorityai.js:2967-3011`). */
const MESSAGES = [
  "APPROACH",
  "BACK_OFF",
  "APPROACH_COORDINATES",
  "HOLD_POSITION",
  "TRY_AGAIN_LATER",
  "TOO_BIG_TO_DOCK",
  "DOCKING_REFUSED",
] as const;

/** One generated case over escort/formation's world (#1 the mother, #2 and #3 her escorts, #100 the main station). */
interface Case {
  readonly self: EntityId;
  readonly target: EntityId;
  readonly scanner: readonly EntityId[];
  readonly mainStation: EntityId;
  readonly inRange: readonly number[];
  readonly fuel: number;
  readonly motor: boolean;
  readonly home: number;
  readonly hostile: boolean;
  readonly tree: string;
  readonly params: Record<string, ParamValue>;
  readonly draws: readonly number[];
  readonly docking: (typeof MESSAGES)[number] | null;
  readonly exit: boolean;
  readonly offer: boolean;
  readonly hazard: EntityId;
  readonly safe: Vec3 | undefined;
  readonly wormhole: Vec3 | undefined;
  readonly expiry: number;
}

/** Ids of the world, a dead one (999) and none (0). */
const idArb = fc.constantFrom<EntityId>(0, 1, 2, 3, 100, 999);
const systemArb = fc.integer({ min: -1, max: 255 });
const vecArb: fc.Arbitrary<Vec3> = fc.record({
  x: fc.double({ noNaN: true }),
  y: fc.double({ noNaN: true }),
  z: fc.double({ noNaN: true }),
});

const caseArb: fc.Arbitrary<Case> = fc.record({
  self: fc.constantFrom<EntityId>(1, 2, 3, 999),
  target: idArb,
  scanner: fc.array(idArb),
  mainStation: idArb,
  inRange: fc.array(systemArb),
  fuel: fc.nat({ max: 70 }),
  motor: fc.boolean(),
  home: systemArb,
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
  docking: fc.option(fc.constantFrom(...MESSAGES), { nil: null }),
  exit: fc.boolean(),
  offer: fc.boolean(),
  hazard: fc.constantFrom<EntityId>(
    0,
    1,
    2,
    100,
    999,
    FAKE_PLANET_ID,
    FAKE_SUN_ID,
  ),
  safe: fc.option(vecArb, { nil: undefined }),
  wormhole: fc.option(vecArb, { nil: undefined }),
  expiry: fc.double({ noNaN: true }),
});

const FORMATION = loadAiFixture("escort/formation");

/** The case's world: escort/formation's view with the generated facts over it. */
function viewOf(c: Case, overrides: Partial<WorldView>): WorldView {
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
    systemsInRange: () => c.inRange,
    fuel: () => c.fuel,
    hyperspaceMotor: () => c.motor,
    systems: () => ({ home: c.home, destination: -1 }),
    hasHostileTarget: () => c.hostile,
    courseHazard: () => c.hazard,
    safeCourse: () => c.safe,
    wormhole: (id) =>
      c.wormhole === undefined
        ? undefined
        : { id, position: c.wormhole, expiryTime: c.expiry, destination: 0 },
    ...overrides,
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

/** The station's answer of the case: the message at a point 1 km out. */
function answerOf(c: Case): DockingInstructions | null {
  if (c.docking === null) return null;
  const answer: unknown = {
    aiMessage: c.docking,
    destination: { x: 0, y: 0, z: -1000 },
    speed: 100,
    range: 500,
    matchRotation: false,
    dockingStage: 4,
  };
  return answer as DockingInstructions;
}

/** The case's context with a control that records every call and answers as the case says. */
function contextOf(
  c: Case,
  overrides: Partial<WorldView> = {},
): { readonly ctx: AiContext; readonly calls: readonly ReplayCall[] } {
  const calls: ReplayCall[] = [];
  const answers: Readonly<Record<string, unknown>> = {
    requestDockingInstructions: answerOf(c),
    exitSystem: c.exit,
    offerToEscort: c.offer,
  };
  const ctl = new Proxy({} as AiContext["ctl"], {
    get(_target, member) {
      if (typeof member !== "string") return undefined;
      return (...args: unknown[]) => {
        calls.push({ member, args });
        return answers[member];
      };
    },
  });
  let next = 0;
  return {
    ctx: {
      self: c.self,
      view: viewOf(c, overrides),
      ctl,
      ai: componentOf(c),
      random: () => {
        const value = c.draws[next % c.draws.length] ?? 0;
        next += 1;
        return value;
      },
    },
    calls,
  };
}

/** A fleeing escort: #2 of escort/formation, no target, no cascade, no wormhole, no witchspace flight. */
function fleeCase(): Case {
  return {
    self: 2,
    target: 0,
    scanner: [],
    mainStation: 100,
    inRange: [],
    fuel: 0,
    motor: false,
    home: -1,
    hostile: false,
    tree: "escort",
    params: {},
    draws: [0.5],
    docking: null,
    exit: false,
    offer: false,
    hazard: 0,
    safe: undefined,
    wormhole: undefined,
    expiry: 0,
  };
}

/** The ship sets of a run (destination, range, speed), in order. */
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

/** The behaviours a run entered, in order. */
function performsOf(calls: readonly ReplayCall[]): unknown[] {
  return calls.filter((c) => c.member === "perform").map((c) => c.args[1]);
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
