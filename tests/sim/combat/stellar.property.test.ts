// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The contact pass with the planet and the sun is total and does not depend on
 * the order of the store (DEATH-03, Phase 29, T-29-05).
 *
 * The expected victims of the second property come from the rule, not from the
 * code: each ship is placed at a chosen share of its own reach of one body, at
 * most 99 % (it touches) or at least 101 % (it does not), so the answer is known
 * before the pass runs. The exact boundary is a unit test of `stellar.test.ts`.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { stellarContacts } from "../../../src/sim/combat/stellar.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import {
  add,
  identity,
  length,
  normalizeVec,
  scale,
  vec,
} from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import { PLANET_ID, SUN_ID } from "../../../src/sim/world/ids.js";
import type { BehaviourId, EntityId } from "../../../src/sim/world/ids.js";
import type { SystemLayout } from "../../../src/sim/world/layout.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { laveFixture } from "../../helpers/lave.js";

/** Two bodies 1,000 km apart, so nothing near one is near the other. */
const LAYOUT: SystemLayout = {
  ...laveFixture().layout,
  planet: { position: vec(0, 0, 0), radius: 50_000 },
  sun: { position: vec(0, 1_000_000, 0), radius: 100_000 },
};

/** A coordinate or a radius as a broken caller could leave it. */
const hostileArb: fc.Arbitrary<number> = fc.oneof(
  { weight: 2, arbitrary: fc.double({ min: -2e5, max: 2e5, noNaN: true }) },
  { weight: 1, arbitrary: fc.double() },
  {
    weight: 1,
    arbitrary: fc.constantFrom(
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
    ),
  },
);

const hostilePlaceArb = fc.record({
  x: hostileArb,
  y: hostileArb,
  z: hostileArb,
});

const behaviourArb: fc.Arbitrary<BehaviourId> = fc.constantFrom(
  "IDLE",
  "LAND_ON_PLANET",
  "AVOID_COLLISION",
);

const directionArb: fc.Arbitrary<Vec3> = fc
  .tuple(fc.integer(), fc.integer(), fc.integer())
  .map(([x, y, z]) => vec(x, y, z))
  .map((v) => (length(v) > 0 ? normalizeVec(v) : vec(1, 0, 0)));

interface ShipPlan {
  readonly near: "planet" | "sun";
  readonly direction: Vec3;
  /** The centre distance as a share of the ship's reach of the body. */
  readonly share: number;
  readonly radius: number;
  readonly behaviour: BehaviourId;
  /** Breaks the pose or the radius, so the ship touches nothing. */
  readonly broken: "no" | "position" | "radius";
  /** Where the ship comes in the second world's spawn order. */
  readonly order: number;
}

const shipPlanArb: fc.Arbitrary<ShipPlan> = fc.record({
  near: fc.constantFrom("planet" as const, "sun" as const),
  direction: directionArb,
  share: fc.oneof(
    fc.double({ min: 0, max: 0.99, noNaN: true }),
    fc.double({ min: 1.01, max: 3, noNaN: true }),
  ),
  radius: fc.double({ min: 1, max: 500, noNaN: true }),
  behaviour: behaviourArb,
  broken: fc.oneof(
    { weight: 6, arbitrary: fc.constant("no" as const) },
    { weight: 1, arbitrary: fc.constant("position" as const) },
    { weight: 1, arbitrary: fc.constant("radius" as const) },
  ),
  order: fc.integer(),
});

describe("stellarContacts, for any input", () => {
  it("should never throw and list each target at most once, the store's in ascending id", () => {
    fc.assert(
      fc.property(
        hostilePlaceArb,
        fc.array(
          fc.record({
            position: hostilePlaceArb,
            radius: hostileArb,
            behaviour: behaviourArb,
          }),
        ),
        fc.boolean(),
        (playerAt, ships, stepped) => {
          const world = createWorld(1);
          for (const { position, radius, behaviour } of ships) {
            const entity = spawnShip(world);
            entity.position = position;
            entity.radius = radius;
            entity.nav.behaviour = behaviour;
          }

          const targets = stellarContacts(
            world,
            stepped,
            playerIn(playerAt),
            LAYOUT,
          ).map(({ target }) => target);

          // The player's id is the lowest, and a strictly ascending list holds
          // no target twice.
          for (const [i, target] of targets.entries()) {
            expect(target).toBeGreaterThan(targets[i - 1] ?? 0);
          }
        },
      ),
      { seed: 20262901, numRuns: 300 },
    );
  });

  it("should destroy exactly the ships inside a reach, in whatever order they were spawned", () => {
    let victims = 0;
    fc.assert(
      fc.property(fc.array(shipPlanArb), (ships) => {
        const expected = ships.flatMap((ship, i) =>
          touchedBy(ship) === undefined ? [] : [[i, touchedBy(ship)]],
        );
        const reordered = ships
          .map((ship, i) => ({ ship, i }))
          .sort((a, b) => a.ship.order - b.ship.order || b.i - a.i);

        expect(contactsOf(ships.map((ship, i) => ({ ship, i })))).toEqual(
          expected,
        );
        expect(contactsOf(reordered)).toEqual(expected);
        victims += expected.length;
      }),
      { seed: 20262902, numRuns: 300 },
    );
    // Not vacuous: the runs held ships that touch a body.
    expect(victims).toBeGreaterThan(100);
  });
});

// Helpers

/** The body the rule gives for a plan, from its placement alone. */
function touchedBy(ship: ShipPlan): EntityId | undefined {
  if (ship.broken !== "no" || ship.share > 1) return undefined;
  if (ship.near === "sun") return SUN_ID;
  return ship.behaviour === "LAND_ON_PLANET" ? undefined : PLANET_ID;
}

/** The plan index and the source of each contact, by plan index. */
function contactsOf(
  ships: readonly { readonly ship: ShipPlan; readonly i: number }[],
): [number, EntityId][] {
  const world = createWorld(1);
  const indexOf = new Map<EntityId, number>();
  for (const { ship, i } of ships) {
    const entity = spawnShip(world);
    const body = LAYOUT[ship.near];
    const reach = body.radius + ship.radius;
    entity.position = add(
      body.position,
      scale(ship.direction, reach * ship.share),
    );
    entity.radius = ship.radius;
    entity.nav.behaviour = ship.behaviour;
    if (ship.broken === "position") {
      entity.position = { ...entity.position, y: Number.NaN };
    }
    if (ship.broken === "radius") entity.radius = Number.POSITIVE_INFINITY;
    indexOf.set(entity.id, i);
  }
  return stellarContacts(world, true, playerIn(vec(1e7, 0, 0)), LAYOUT)
    .map(({ target, source }): [number, EntityId] => [
      indexOf.get(target) ?? -1,
      source,
    ])
    .sort(([a], [b]) => a - b);
}

function spawnShip(world: World): Entity {
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey: "adder",
      scanClass: "CLASS_NEUTRAL",
      position: vec(1e7, 0, 0),
      orientation: identity(),
      radius: 30,
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

function playerIn(position: Vec3): FlightState {
  const player = initFlightState(LAYOUT);
  player.mode = "inFlight";
  player.position = position;
  return player;
}
