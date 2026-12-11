// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The Phase 23 fact members of `WorldView` (plan 23-04) are total and hand out
 * copies: for arbitrary ids, ranges, keys and positions every member returns
 * a finite value or its documented empty answer and never throws, and a
 * returned object mutated by the caller changes nothing in the world, the
 * facts or a later answer.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { initFlightState } from "../../../src/sim/flight/state.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import { identity, vec } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import type { NpcStepFacts } from "../../../src/sim/npc/stats.js";
import {
  AI_EQUIPMENT_KEYS,
  NO_ENTITY,
  PLANET_ID,
  WITCHPOINT_BUOY_ID,
} from "../../../src/sim/world/ids.js";
import type { EntityId } from "../../../src/sim/world/ids.js";
import { serializeWorldSection } from "../../../src/sim/world/serialize.js";
import type { WorldView } from "../../../src/sim/world/view.js";
import { createWorldView } from "../../../src/sim/world/view-impl.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { rowSystemFacts } from "../../helpers/ai-facts.js";
import { laveFixture } from "../../helpers/lave.js";

const { layout } = laveFixture();

const STATION_ALLEGIANCES = [
  "galcop",
  "hunter",
  "neutral",
  "pirate",
  "thargoid",
];

describe("the Phase 23 fact members", () => {
  it("should always answer a finite value or the documented empty answer, never throwing", () => {
    fc.assert(factMembersProperty());
  });

  it("should answer finite values for the recorded seed whose safe course went non-finite", () => {
    // The remote run that found the denormal destination (todo
    // 2026-12-07-safe-course-non-finite-on-denormal-destination).
    fc.assert(factMembersProperty(), { seed: -348603399, numRuns: 100 });
  });

  it("should steer round the planet with a zero outward push when the offset from its centre underflows", () => {
    // Arrange: the recorded counterexample. The witchpoint buoy sits at the
    // origin and the planet straight ahead on -z, so the course's nearest point
    // to the planet's centre is off it by a non-zero y whose square underflows
    // to 0. Oolite's `HPvector_normal` answers the zero vector there
    // (`OOHPVector.h:288-291`, `Universe.m:5455-5458`): the waypoint is pushed
    // only backward, three parts of the clamped reach.
    const view = factsView(worldOf([]));
    const self = view.body(WITCHPOINT_BUOY_ID);
    const planet = view.body(PLANET_ID);
    const destination = { x: 0, y: 5e-324, z: -1.1134798161086796e-154 };
    const cr = 1.2 * ((planet?.radius ?? 0) + (self?.radius ?? 0));

    // Act
    const course = view.safeCourse(
      WITCHPOINT_BUOY_ID,
      destination,
      -452760.00000000006,
    );

    // Assert
    expect(self?.position).toEqual({ x: 0, y: 0, z: 0 });
    expect(planet?.position).toEqual({ x: 0, y: 0, z: -452760 });
    expect(course?.x).toBe(0);
    expect(course?.y).toBe(0);
    expect(course?.z).toBeCloseTo(-452760 + 0.75 * cr * 5, 6);
  });

  it("should answer the destination itself when the course direction's squared length underflows", () => {
    // Arrange: a destination a denormal step from the buoy. Oolite's component
    // test passes (`Universe.m:5402-5405`) and `HPvector_normal` answers the
    // zero vector, so no body lies ahead and nothing is on the route.
    const view = factsView(worldOf([]));
    const destination = { x: 0, y: 5e-324, z: 0 };

    // Act
    const course = view.safeCourse(WITCHPOINT_BUOY_ID, destination, -1e6);
    const hazard = view.courseHazard(WITCHPOINT_BUOY_ID, destination, -1e6);

    // Assert
    expect(course).toEqual(destination);
    expect(hazard).toBe(NO_ENTITY);
  });

  it("should never let a caller change the world or a later answer through a returned object", () => {
    fc.assert(
      fc.property(worldArb(), positionArb(), (ships, destination) => {
        // Arrange
        const world = worldOf(ships);
        const facts: NpcStepFacts = { system: rowSystemFacts() };
        const view = createWorldView(
          world,
          player(),
          layout,
          0,
          undefined,
          facts,
        );
        const ids = view.scan(view.mainStation(), 1e12);
        const before = serializeWorldSection(world);
        const answersBefore = answersOf(view, ids, destination);

        // Act: corrupt every object and array the members hand out.
        scribble(view.systemInfo());
        scribble(view.systemsInRange(7));
        scribble(view.routeTo(2));
        for (const id of ids) {
          scribble(view.cargoSpace(id));
          scribble(view.systems(id));
          scribble(view.safeCourse(id, destination, 0));
        }

        // Assert
        expect(serializeWorldSection(world)).toBe(before);
        expect(answersOf(view, ids, destination)).toEqual(answersBefore);
        expect(facts.system?.neighbourhood.inRange(7)).toEqual([1, 3]);
      }),
    );
  });

  it("should always answer the documented empty value for every fact-derived member when the step passes no facts", () => {
    // A world that never passes `NpcStepFacts.system` or `playerIdentTarget`
    // (every Phase 14 and 17 world) reads nothing new through the view.
    fc.assert(
      fc.property(
        worldArb(),
        idArb(),
        fc.double(),
        fc.constantFrom("EQ_FUEL_SCOOPS", "EQ_CARGO_SCOOPS"),
        fc.string(),
        fc.boolean(),
        (ships, id, range, scoop, category, emptyFacts) => {
          // Arrange: no facts at all, or the steering facts alone.
          const world = worldOf(ships);
          const view = createWorldView(
            world,
            player(),
            layout,
            0,
            undefined,
            emptyFacts ? {} : undefined,
          );
          const ids = [id, ...view.scan(view.mainStation(), 1e12)];

          // Act / Assert
          expect(view.playerIdentTarget()).toBe(NO_ENTITY);
          expect(view.systemInfo()).toBeUndefined();
          expect(view.systemsInRange(range)).toEqual([]);
          expect(view.distanceToSystem(id)).toBe(-1);
          expect(view.routeTo(id)).toEqual([]);
          for (const ship of ids) {
            expect(view.equipment(ship, scoop)).toBe(false);
            expect(view.shipInRoleCategory(ship, category)).toBe(false);
            expect(view.cargoSpace(ship).capacity).toBe(0);
            expect(view.cargoSpace(ship).available).toBe(0);
          }
        },
      ),
    );
  });
});

// Helpers

interface ShipSpec {
  readonly position: Vec3;
  readonly cargo: number;
  readonly fuel: number;
  readonly bounty: number;
  readonly specKey: string;
  readonly role: string;
}

/**
 * Every fact member answers a finite value or its documented empty answer and
 * never throws, for arbitrary worlds, ids, ranges and destinations.
 */
function factMembersProperty() {
  return fc.property(
    worldArb(),
    idArb(),
    fc.double(),
    positionArb(),
    fc.double(),
    fc.constantFrom(...AI_EQUIPMENT_KEYS),
    fc.string(),
    (ships, id, range, destination, desiredRange, key, category) => {
      // Arrange
      const world = worldOf(ships);
      const view = factsView(world);

      // Act
      const info = view.systemInfo();
      const inRange = view.systemsInRange(range);
      const distance = view.distanceToSystem(id);
      const route = view.routeTo(id);
      const allegiance = view.stationAllegiance(id);
      const fuel = view.fuel(id);
      const hold = view.cargoSpace(id);
      const systems = view.systems(id);
      const course = view.safeCourse(id, destination, desiredRange);
      const hazard = view.courseHazard(id, destination, desiredRange);

      // Assert
      expect(info?.systemId).toBe(0);
      for (const system of [...inRange, ...route]) {
        expect(Number.isInteger(system)).toBe(true);
      }
      expect(distance === -1 || distance >= 0).toBe(true);
      expect(Number.isFinite(distance)).toBe(true);
      expect(
        allegiance === undefined || STATION_ALLEGIANCES.includes(allegiance),
      ).toBe(true);
      expect(typeof view.equipment(id, key)).toBe("boolean");
      expect(typeof view.shipInRoleCategory(id, category)).toBe("boolean");
      expect(Number.isInteger(fuel) && fuel >= 0).toBe(true);
      for (const value of [hold.capacity, hold.used, hold.available]) {
        expect(Number.isInteger(value) && value >= 0).toBe(true);
      }
      expect(Number.isInteger(systems.home)).toBe(true);
      expect(Number.isInteger(systems.destination)).toBe(true);
      if (course !== undefined) {
        expect(Number.isFinite(course.x)).toBe(true);
        expect(Number.isFinite(course.y)).toBe(true);
        expect(Number.isFinite(course.z)).toBe(true);
      }
      expect(Number.isInteger(hazard)).toBe(true);
    },
  );
}

function worldArb(): fc.Arbitrary<readonly ShipSpec[]> {
  return fc.array(
    fc.record({
      position: fc.record({
        x: fc.integer({ min: -200_000, max: 200_000 }),
        y: fc.integer({ min: -200_000, max: 200_000 }),
        z: fc.integer({ min: -200_000, max: 200_000 }),
      }),
      cargo: fc.integer({ min: 0, max: 20 }),
      fuel: fc.integer({ min: 0, max: 70 }),
      bounty: fc.integer({ min: 0, max: 60 }),
      specKey: fc.constantFrom("adder", "test-ship", "unknown-kind"),
      role: fc.constantFrom("", "pirate", "trader"),
    }),
  );
}

/** Ids from every family: static, player, dynamic, unused, and malformed. */
function idArb(): fc.Arbitrary<EntityId> {
  return fc.oneof(
    fc.integer({ min: 0, max: 130 }),
    fc.integer(),
    fc.constantFrom(
      Number.NaN,
      Number.POSITIVE_INFINITY,
      -1,
      0.5,
      2 ** 53,
      NO_ENTITY,
    ),
  );
}

function positionArb(): fc.Arbitrary<Vec3> {
  return fc.record({ x: fc.double(), y: fc.double(), z: fc.double() });
}

function worldOf(ships: readonly ShipSpec[]): World {
  const world = createWorld(1);
  for (const ship of ships) {
    spawnEntity(
      world,
      {
        kind: "ship",
        specKey: ship.specKey,
        scanClass: "CLASS_NEUTRAL",
        position: vec(ship.position.x, ship.position.y, ship.position.z),
        orientation: identity(),
        radius: 30,
        cargo: ship.cargo,
        fuel: ship.fuel,
        bounty: ship.bounty,
        role: ship.role,
      },
      0,
    );
  }
  return world;
}

function player(): FlightState {
  const state = initFlightState(layout);
  state.mode = "inFlight";
  return state;
}

function factsView(world: World): WorldView {
  return createWorldView(world, player(), layout, 0, undefined, {
    system: rowSystemFacts(),
  });
}

/** Every Phase 23 answer of the view for `ids`, as plain data. */
function answersOf(
  view: WorldView,
  ids: readonly EntityId[],
  destination: Vec3,
): unknown {
  return {
    info: view.systemInfo(),
    inRange: view.systemsInRange(7),
    route: view.routeTo(2),
    perShip: ids.map((id) => ({
      hold: view.cargoSpace(id),
      systems: view.systems(id),
      course: view.safeCourse(id, destination, 0),
    })),
  };
}

/** Overwrite every own property of an object or array the view returned. */
function scribble(value: unknown): void {
  if (typeof value !== "object" || value === null) return;
  for (const key of Reflect.ownKeys(value)) {
    if (key !== "length") Reflect.set(value, key, -12_345);
  }
  if (Array.isArray(value)) Reflect.set(value, value.length, -12_345);
}
