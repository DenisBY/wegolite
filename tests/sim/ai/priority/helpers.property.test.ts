// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The engine helpers, the combat and escort conditions and the route
 * conditions are total (Phase 23 plans 23-12 and 23-14, threat T-23-24):
 * over generated worlds (any ships, dead ids in groups, escorts, targets and
 * defense targets, missing groups, stations or not, a player or not, a hold,
 * a route and a motor or not) and arbitrary packed params, each one returns
 * its type and never throws, 200 cases per function.
 *
 * `oddsAssessment` divides the two sides' assessments as Oolite does
 * (`:1165`), so a target whose side assesses to 0 gives Infinity or NaN, the
 * JS answer; the property asks only that the value is the number it caches.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { COMBAT_CONDITIONS } from "../../../../src/sim/ai/priority/conditions-combat.js";
import { ROUTE_CONDITIONS } from "../../../../src/sim/ai/priority/conditions-route.js";
import { SUPPLIES_CONDITIONS } from "../../../../src/sim/ai/priority/conditions-supplies.js";
import { HELPERS } from "../../../../src/sim/ai/priority/helpers.js";
import {
  PRIORITY_PARAM_KEYS,
  cachedOdds,
  playerRole,
  playerRoleKnown,
} from "../../../../src/sim/ai/priority/state.js";
import { writeConstructorState } from "../../../../src/sim/ai/priority/state.js";
import type {
  AiComponent,
  AiContext,
  ParamValue,
} from "../../../../src/sim/ai/types.js";
import type { ShipControl } from "../../../../src/sim/world/control.js";
import {
  NO_ENTITY,
  SCAN_CLASSES,
  type BodyKind,
  type EntityId,
  type ScanClass,
} from "../../../../src/sim/world/ids.js";
import type {
  BodyView,
  ShipView,
  StationAllegiance,
  WorldView,
} from "../../../../src/sim/world/view.js";
import { loadAiFixture, recordingControl } from "./replay.js";

const RUNS = { numRuns: 200 };

describe("the helpers' and conditions' totality", () => {
  it.each(Object.entries(COMBAT_CONDITIONS))(
    "should answer a boolean and never throw: %s",
    (_name, condition) => {
      fc.assert(
        fc.property(caseArb, (c) => {
          // Act
          const result = condition(contextOf(c));

          // Assert
          expect(typeof result).toBe("boolean");
        }),
        RUNS,
      );
    },
  );

  it.each(Object.entries(ROUTE_CONDITIONS))(
    "should answer a boolean and never throw: %s (plan 23-14)",
    (_name, condition) => {
      fc.assert(
        fc.property(caseArb, (c) => {
          // Act
          const result = condition(contextOf(c));

          // Assert
          expect(typeof result).toBe("boolean");
        }),
        RUNS,
      );
    },
  );

  it.each(Object.entries(SUPPLIES_CONDITIONS))(
    "should answer a boolean and never throw: %s (plan 23.1-07)",
    (_name, condition) => {
      fc.assert(
        fc.property(caseArb, (c) => {
          // Act
          const result = condition(contextOf(c));

          // Assert
          expect(typeof result).toBe("boolean");
        }),
        RUNS,
      );
    },
  );

  it.each(BOOLEAN_HELPERS.map((name) => [name]))(
    "should answer a boolean and never throw: %s",
    (name) => {
      fc.assert(
        fc.property(caseArb, (c) => {
          // Act
          const result = callHelper(name, contextOf(c), c);

          // Assert
          expect(typeof result).toBe("boolean");
        }),
        RUNS,
      );
    },
  );

  it.each([["cruiseSpeed"], ["fineThreshold"], ["threatAssessment"]] as const)(
    "should answer a finite number and never throw: %s",
    (name) => {
      fc.assert(
        fc.property(caseArb, (c) => {
          // Act
          const result = callHelper(name, contextOf(c), c);

          // Assert
          expect(Number.isFinite(result)).toBe(true);
        }),
        RUNS,
      );
    },
  );

  it("should answer a number that it caches and never throw: oddsAssessment", () => {
    fc.assert(
      fc.property(caseArb, (c) => {
        // Arrange
        const ctx = contextOf(c);
        const before = cachedOdds(ctx.ai);
        const isCachedHit =
          before !== null && before !== 0 && !Number.isNaN(before);

        // Act
        const odds = HELPERS.oddsAssessment(ctx);

        // Assert
        expect(typeof odds).toBe("number");
        const after = cachedOdds(ctx.ai);
        if (isCachedHit) {
          // A truthy cached value is answered as it is (`:1080-1083`).
          expect(Object.is(odds, before)).toBe(true);
        } else if (odds === 10 && Object.is(after, before)) {
          // No target: 10, and the stale falsy cache stays (`:1085-1088`).
        } else if (after !== null) {
          expect(Object.is(after, odds)).toBe(true);
        }
      }),
      RUNS,
    );
  });

  it("should answer an allegiance the view knows and never throw: stationAllegiance", () => {
    fc.assert(
      fc.property(caseArb, (c) => {
        // Act
        const allegiance = HELPERS.stationAllegiance(contextOf(c), c.other);

        // Assert
        expect(ALLEGIANCES).toContain(allegiance);
      }),
      RUNS,
    );
  });

  it("should keep a decided role, decide one of the weights otherwise, and never throw: playerRoleAssessment", () => {
    fc.assert(
      fc.property(caseArb, (c) => {
        // Arrange: the generated view has no started leader, so the ship
        // decides alone (:1192-1202).
        const ctx = contextOf(c);
        const before = playerRole(ctx.ai);

        // Act
        HELPERS.playerRoleAssessment(ctx);

        // Assert
        expect(playerRole(ctx.ai)).toBe(before ?? "player-unknown");
        expect(playerRoleKnown(ctx.ai)).toBe(true);
      }),
      RUNS,
    );
  });

  it("should answer a station the view knows or none, twice the same, and never throw: homeStation", () => {
    // Arrange / Act / Assert
    fc.assert(
      fc.property(caseArb, (c) => {
        const ctx = contextOf(c);
        const home = HELPERS.homeStation(ctx);
        expect(home === NO_ENTITY || ctx.view.body(home) !== undefined).toBe(
          true,
        );
        expect(HELPERS.homeStation(ctx)).toBe(home);
      }),
      RUNS,
    );
  });

  it("should cover every helper of HELPERS", () => {
    // Assert
    expect(
      [
        ...BOOLEAN_HELPERS,
        "cruiseSpeed",
        "fineThreshold",
        "homeStation",
        "threatAssessment",
        "oddsAssessment",
        "stationAllegiance",
        "playerRoleAssessment",
      ].sort(),
    ).toEqual(Object.keys(HELPERS).sort());
  });
});

// Helpers

const ALLEGIANCES: readonly StationAllegiance[] = [
  "galcop",
  "hunter",
  "neutral",
  "pirate",
  "thargoid",
];

const BOOLEAN_HELPERS = [
  "allied",
  "checkScannerWithPredicate",
  "friendlyStation",
  "hostileStation",
  "ignorePlayerFriendlyFire",
  "isAggressive",
  "isEscaping",
  "isFighting",
  "respondToThargoids",
  "shipInRoleCategory",
] as const;

type HelperName =
  | (typeof BOOLEAN_HELPERS)[number]
  | "cruiseSpeed"
  | "fineThreshold"
  | "threatAssessment";

/** Call a helper with the case's other id and flags as its arguments. */
function callHelper(name: HelperName, ctx: AiContext, c: Case): unknown {
  switch (name) {
    case "allied":
      return HELPERS.allied(ctx, c.self, c.other);
    case "checkScannerWithPredicate":
      return HELPERS.checkScannerWithPredicate(ctx, (_, s) => s % 2 === 0);
    case "friendlyStation":
      return HELPERS.friendlyStation(ctx, c.other);
    case "hostileStation":
      return HELPERS.hostileStation(ctx, c.other);
    case "ignorePlayerFriendlyFire":
      return HELPERS.ignorePlayerFriendlyFire(ctx);
    case "isAggressive":
      return HELPERS.isAggressive(ctx, c.other);
    case "isEscaping":
      return HELPERS.isEscaping(ctx, c.other);
    case "isFighting":
      return HELPERS.isFighting(ctx, c.other);
    case "respondToThargoids":
      return HELPERS.respondToThargoids(ctx, c.other, c.flag);
    case "shipInRoleCategory":
      return HELPERS.shipInRoleCategory(ctx, c.other, c.category);
    case "cruiseSpeed":
      return HELPERS.cruiseSpeed(ctx);
    case "fineThreshold":
      return HELPERS.fineThreshold(ctx);
    case "threatAssessment":
      return HELPERS.threatAssessment(ctx, c.other, c.flag);
    default: {
      const exhaustive: never = name;
      return exhaustive;
    }
  }
}

/** One generated body. */
interface BodyFacts {
  readonly id: EntityId;
  readonly kind: BodyKind;
  readonly scanClass: ScanClass;
  readonly position: { x: number; y: number; z: number };
  readonly speed: number;
  readonly maxSpeed: number;
  readonly energy: number;
  readonly maxEnergy: number;
  readonly bounty: number;
  readonly role: string;
  readonly groupId: EntityId;
  readonly ownerId: EntityId;
  readonly targetId: EntityId;
  readonly hostile: boolean;
  readonly fleeing: boolean;
  readonly alert: number;
  readonly threat: number;
  readonly defense: readonly EntityId[];
  readonly allegiance: StationAllegiance | undefined;
}

/** One generated case: a world, the actor's params, its draws and arguments. */
interface Case {
  readonly bodies: readonly BodyFacts[];
  readonly self: EntityId;
  readonly other: EntityId;
  readonly playerId: EntityId;
  /** Group id (as a key) to its leader. */
  readonly leaders: Readonly<Record<string, EntityId>>;
  readonly params: Record<string, ParamValue>;
  readonly tree: string;
  readonly draws: readonly number[];
  readonly flag: boolean;
  readonly category: string;
  readonly government: number | null;
  readonly score: number;
}

const ID_POOL = [1, 2, 3, 4, 5, 6, 7, 8] as const;
const idArb = fc.constantFrom<EntityId>(NO_ENTITY, ...ID_POOL, 99);
const coord = fc.double({ min: -60000, max: 60000, noNaN: true });
const roleArb = fc.constantFrom(
  "",
  "trader",
  "pirate",
  "escort",
  "player",
  "police",
  "player-unknown",
);

const bodyArb = (id: EntityId): fc.Arbitrary<BodyFacts> =>
  fc.record({
    id: fc.constant(id),
    kind: fc.constantFrom<BodyKind>(
      "ship",
      "ship",
      "station",
      "player",
      "cargo",
      "wreckage",
      "missile",
      "buoy",
    ),
    scanClass: fc.constantFrom<ScanClass>(...SCAN_CLASSES),
    position: fc.record({ x: coord, y: coord, z: coord }),
    speed: fc.double({ min: 0, max: 1000, noNaN: true }),
    maxSpeed: fc.double({ min: 0, max: 1000, noNaN: true }),
    energy: fc.double({ min: 0, max: 1024, noNaN: true }),
    maxEnergy: fc.double({ min: 0, max: 1024, noNaN: true }),
    bounty: fc.nat({ max: 255 }),
    role: roleArb,
    groupId: idArb,
    ownerId: idArb,
    targetId: idArb,
    hostile: fc.boolean(),
    fleeing: fc.boolean(),
    alert: fc.integer({ min: 0, max: 3 }),
    threat: fc.double({ min: -2, max: 30, noNaN: true }),
    defense: fc.array(idArb, { maxLength: 6 }),
    allegiance: fc.option(fc.constantFrom(...ALLEGIANCES), {
      nil: undefined,
    }),
  });

/** Params of any shape on the packed keys, then the tree and a started component's keys. */
const paramsArb = fc.dictionary(
  fc.constantFrom(...PRIORITY_PARAM_KEYS),
  fc.oneof(
    fc.anything(),
    fc.array(fc.oneof(idArb, fc.double()), { maxLength: 40 }),
    fc.integer(),
  ),
) as fc.Arbitrary<Record<string, ParamValue>>;

const caseArb: fc.Arbitrary<Case> = fc
  .tuple(...ID_POOL.map((id) => fc.option(bodyArb(id), { nil: undefined })))
  .chain((maybe) =>
    fc.record({
      // Some ids are dead (absent) and still named by groups, targets,
      // owners and defense targets; the actor itself may be dead.
      bodies: fc.constant(maybe.filter((b): b is BodyFacts => b !== undefined)),
      self: fc.constantFrom<EntityId>(...ID_POOL),
      other: idArb,
      playerId: idArb,
      leaders: fc.dictionary(fc.constantFrom(...ID_POOL.map(String)), idArb),
      params: paramsArb,
      tree: fc.constantFrom(
        "trader",
        "trader-smuggler",
        "trader-courier",
        "escort",
        "replay",
      ),
      draws: fc.array(
        fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true }),
        { minLength: 1 },
      ),
      flag: fc.boolean(),
      category: fc.constantFrom(
        "oolite-pirate",
        "oolite-trader-dislike",
        "unknown",
      ),
      government: fc.option(fc.integer({ min: 0, max: 7 }), { nil: null }),
      score: fc.nat({ max: 100000 }),
    }),
  );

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

/** The case's world as a `WorldView` (every member answers from the generated bodies). */
function viewOf(c: Case): WorldView {
  const byId = (id: EntityId): BodyFacts | undefined =>
    id === NO_ENTITY ? undefined : c.bodies.find((b) => b.id === id);
  const body = (id: EntityId): BodyView | undefined => {
    const b = byId(id);
    if (b === undefined) return undefined;
    return {
      id,
      kind: id === c.playerId ? "player" : b.kind,
      scanClass: b.scanClass,
      position: b.position,
      orientation: { w: 1, x: 0, y: 0, z: 0 },
      speed: b.speed,
      totalSpeed: b.speed,
      velocity: { x: 0, y: 0, z: -b.speed },
      radius: 0,
    };
  };
  const ship = (id: EntityId): ShipView | undefined => {
    const b = byId(id);
    const v = body(id);
    if (b === undefined || v === undefined || id === c.playerId) {
      return undefined;
    }
    return {
      ...v,
      behaviour: "IDLE",
      targetId: b.targetId,
      destination: b.position,
      desiredRange: 0,
      desiredSpeed: 0,
      bounty: b.bounty,
      role: b.role,
      groupId: b.groupId,
      energy: b.energy,
      maxEnergy: b.maxEnergy,
      cargo: 0,
      accuracy: 0,
      escortSlot: 0,
      ownerId: b.ownerId,
      maxSpeed: b.maxSpeed,
    };
  };
  const live = (ids: readonly EntityId[]): EntityId[] =>
    ids.filter((id) => byId(id) !== undefined);
  const roleIn = (role: string, category: string): boolean =>
    category === "oolite-pirate"
      ? role === "pirate"
      : category === "oolite-trader-dislike"
        ? role === "pirate" || role === "player-unknown"
        : false;
  return {
    tick: 3600,
    commsClockStart: 0,
    playerId: c.playerId,
    isValid: (id) => body(id) !== undefined,
    body,
    ship,
    scan: () => [],
    mainStation: () => c.bodies.find((b) => b.kind === "station")?.id ?? 0,
    // Plan 23-14: a buoy stands in for the planet when the case has one.
    mainPlanet: () => c.bodies.find((b) => b.kind === "buoy")?.id ?? NO_ENTITY,
    sun: () => NO_ENTITY,
    markedForFines: () => false,
    playerStanding: () => ({
      legalStatus: byId(c.playerId)?.bounty ?? 0,
      kills: c.score,
    }),
    groupLeader: (groupId) => {
      const leader = c.leaders[String(groupId)] ?? NO_ENTITY;
      return byId(leader) === undefined ? NO_ENTITY : leader;
    },
    groupRecordLeader: (groupId) => c.leaders[String(groupId)] ?? NO_ENTITY,
    scanner: () => live([...ID_POOL]),
    playerIdentTarget: () => byId(c.playerId)?.targetId ?? NO_ENTITY,
    stationTarget: () => NO_ENTITY,
    shipStatus: (id) =>
      body(id) === undefined ? "STATUS_DEAD" : "STATUS_IN_FLIGHT",
    systemInfo: () =>
      c.government === null
        ? undefined
        : { systemId: 7, galaxy: 0, government: c.government, economy: 0 },
    systemsInRange: (range) => (range >= 5 ? [3] : []),
    distanceToSystem: (id) => (id < 0 ? -1 : id * 1.5),
    routeTo: () => [],
    stationAllegiance: (id) => byId(id)?.allegiance,
    equipment: (id) => (byId(id)?.bounty ?? 0) % 2 === 1,
    fuel: (id) => byId(id)?.energy ?? 0,
    damageAssessment: (id) => (byId(id)?.bounty ?? 0) % 3,
    distanceTravelled: () => 0,
    warhead: () => undefined,
    locationFromCode: () => {
      throw new Error("the helpers property view answers no locationFromCode");
    },
    heatInsulation: () => 1,
    randomSpatial: () => {
      throw new Error("the helpers property view answers no randomSpatial");
    },
    cargoSpace: (id) => {
      const used = byId(id)?.bounty ?? 0;
      return { capacity: 20, used, available: Math.max(0, 20 - used) };
    },
    holdComposition: (id) => {
      const bounty = byId(id)?.bounty ?? 0;
      return bounty === 0
        ? []
        : [
            { commodity: "food", quantity: bounty },
            { commodity: "unlisted", quantity: 1 },
          ];
    },
    marketCommodity: (commodity) =>
      commodity === "food"
        ? { priceEconomic: 0.55, peakExport: c.government ?? 0, peakImport: 3 }
        : undefined,
    hyperspaceMotor: (id) => (byId(id)?.bounty ?? 0) % 3 !== 0,
    wormhole: () => undefined,
    systems: (id) => {
      const bounty = byId(id)?.bounty ?? 0;
      return { home: (bounty % 9) - 1, destination: (bounty % 10) - 1 };
    },
    shipInRoleCategory: (id, category) =>
      roleIn(ship(id)?.role ?? "", category),
    roleInCategory: roleIn,
    safeCourse: (_self, destination) => ({ ...destination }),
    courseHazard: () => NO_ENTITY,
    hasHostileTarget: (id) => byId(id)?.hostile ?? false,
    alertCondition: (id) => byId(id)?.alert ?? 0,
    playerScore: () => c.score,
    threatAssessment: (id, full) => {
      const t = byId(id)?.threat ?? 0;
      return full ? t : t / 2;
    },
    targetWeaponRange: () => 0,
    isFleeing: (id) => byId(id)?.fleeing ?? false,
    defenseTargets: (id) => live(byId(id)?.defense ?? []),
    maxEscorts: (id) => (byId(id)?.bounty ?? 0) % 4,
    groupAddedAsGroup: () => false,
    groupMembers: (groupId) =>
      groupId === NO_ENTITY
        ? []
        : c.bodies.filter((b) => b.groupId === groupId).map((b) => b.id),
    escortsOf: (mother) =>
      c.bodies
        .filter((b) => b.ownerId === mother && b.id !== mother)
        .map((b) => b.id),
    sharedParam: () => undefined,
    playerRoleWeights: () => Array.from({ length: 8 }, () => "player-unknown"),
  };
}

/** A control that records and answers nothing (no oracle call matches). */
const quietControl: ShipControl = recordingControl(
  loadAiFixture("core/first-wake"),
  { ship: 0x7ffffffe, tick: 0 },
).ctl;

/** The case's context: its world, a started component, its draws cycled. */
function contextOf(c: Case): AiContext {
  let next = 0;
  return {
    self: c.self,
    view: viewOf(c),
    ctl: quietControl,
    ai: componentOf(c),
    random: () => {
      const value = c.draws[next % c.draws.length] ?? 0;
      next += 1;
      return value;
    },
  };
}
