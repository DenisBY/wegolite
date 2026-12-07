// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * An NPC dumps its cargo (LAW-06, plan 24-12), as Oolite's `dumpCargo` does
 * (`ShipEntity.m:10857-10990`, `OOJSShip.m:2157-2190`, pin 7437f22).
 *
 * The expected eject points are worked out by hand from the numbers of
 * `shipdata.plist` and the model's bounding box, as literals.
 */

import { describe, expect, it } from "vitest";

import { createPriorityAi } from "../../../src/sim/ai/priority.js";
import {
  generateMarket,
  marketSeedForSystem,
} from "../../../src/sim/economy/market.js";
import { add, identity, scale, sub, vec } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import { flightTableFrom, statsFor } from "../../../src/sim/npc/stats.js";
import type { FlightRecord, NpcStepFacts } from "../../../src/sim/npc/stats.js";
import type { DebrisContent } from "../../../src/sim/world/debris.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import { dumpOneNpcPod } from "../../../src/sim/world/npc-dump.js";
import { currentHold, npcHoldCount } from "../../../src/sim/world/npc-hold.js";
import { hashWorld } from "../../../src/sim/world/serialize.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { commoditiesFixture } from "../../helpers/commodities.js";
import {
  debrisFixtureWithBoxes,
  FIXTURE_POD,
} from "../../helpers/debris-fixture.js";
import { sceneView } from "../../helpers/jettison-scenario.js";
import { laveFixture } from "../../helpers/lave.js";
import { realNpcFlightTable } from "../../helpers/npc-flight.js";
import {
  FAR,
  playerInFlight,
  spawnPiece,
} from "../../helpers/scoop-scenario.js";

describe("dumpOneNpcPod", () => {
  it("should throw the front pod of the hold out of the ship's eject point", () => {
    // Arrange
    const world = createWorld(24);
    const trader = spawnTrader(world, 3);
    const hold = currentHold(world, trader, CONTENT);

    // Act
    const pod = dump(world, trader);

    // Assert: aft_eject_position "0.0 -13.25 -23.8" lies inside the Cobra's box
    // grown by the pod's radius of 5.7986 m, and three steps of that radius
    // along its direction (0, -0.48642, 0.87372) are the first to leave it
    // below, at y = -13.25 - 3 x 2.82057 and z = 23.8 + 3 x 5.06638.
    expect(contentsOf(pod)).toEqual(hold[0]);
    expectClose(sub(pod.position, trader.position), vec(0, -21.7117, 38.9991));
    expect(currentHold(world, trader, CONTENT)).toEqual(hold.slice(1));
  });

  it("should throw it out from behind the bounding box of a ship without an eject point", () => {
    // Arrange: every compiled kind authors a point, so the Cobra gets a record
    // without one.
    const world = createWorld(24);
    const trader = spawnTrader(world, 3);
    const flight = flightTableFrom([{ ...RECORD, key: trader.specKey }]);

    // Act
    const pod = dump(world, trader, { flight, debris: CONTENT });

    // Assert: the model ends at z = -37.9071 (`oolite_cobra3.dat`), so Oolite's
    // point is -37.9071 - 5.7986, and Wegolite's is the same behind the ship.
    expectClose(sub(pod.position, trader.position), vec(0, 0, 43.7057));
  });

  it("should turn the eject point with the ship", () => {
    // A half turn about y: ahead is now +z, so behind is -z.
    const world = createWorld(24);
    const trader = spawnTrader(world, 1);
    trader.orientation = { w: 0, x: 0, y: 1, z: 0 };

    const pod = dump(world, trader);

    expectClose(sub(pod.position, trader.position), vec(0, -21.7117, -38.9991));
  });

  it("should push the ship back with the momentum of the pod (ShipEntity.m:10955)", () => {
    const world = createWorld(24);
    const trader = spawnTrader(world, 1);

    const pod = dump(world, trader);

    // The Cobra's hull weighs 214,737.6875 kg.
    expectClose(
      trader.velocity,
      scale(pod.velocity, -FIXTURE_POD.mass / 214_737.6875),
    );
    expect(trader.velocity).not.toEqual(vec(0, 0, 0));
  });

  it("should tell a pirate in scan once, naming the pod and the trader", () => {
    const world = createWorld(24);
    const trader = spawnTrader(world, 2);
    const pirate = spawnPirate(world);

    const pod = dump(world, trader);

    expect(world.aiQueue).toEqual([
      { to: pirate.id, name: "cargoDumpedNearby", a: pod.id, b: trader.id },
    ]);
  });

  it("should throw out a pod without contents when the content names no goods", () => {
    const world = createWorld(24);
    const trader = spawnTrader(world, 2);

    const pod = dump(world, trader, factsWith(debrisFixtureWithBoxes()));

    expect(contentsOf(pod)).toEqual({ commodity: "", amount: 0 });
    expect(npcHoldCount(trader)).toBe(1);
  });

  it("should keep the pod and tell nobody when the world is too full", () => {
    // Arrange
    const world = createWorld(24);
    const trader = spawnTrader(world, 2);
    spawnPirate(world);
    fillTo(world, 244);
    const before = hashWorld(PLAYER, world);

    // Act
    const pod = tryDump(world, trader, FACTS);

    // Assert
    expect(pod).toBeUndefined();
    expect(world.aiQueue).toEqual([]);
    expect(npcHoldCount(trader)).toBe(2);
    expect(hashWorld(PLAYER, world)).toBe(before);
  });

  it.each<[string, number, NpcStepFacts | undefined]>([
    ["an empty hold", 0, factsWith(debrisFixtureWithBoxes())],
    ["no step facts", 2, undefined],
    ["no debris content", 2, { flight: realNpcFlightTable() }],
    [
      "no hull record for the ship",
      2,
      factsWith({ ...debrisFixtureWithBoxes(), hulls: new Map() }),
    ],
  ])("should change nothing with %s", (_, cargo, facts) => {
    const world = createWorld(24);
    const trader = spawnTrader(world, cargo);
    const before = hashWorld(PLAYER, world);

    expect(tryDump(world, trader, facts)).toBeUndefined();
    expect(hashWorld(PLAYER, world)).toBe(before);
  });
});

describe("flightTableFrom and the eject point", () => {
  it("should carry the compiled point in Wegolite's axes", () => {
    const { aftEjectPosition } = statsFor(realNpcFlightTable(), "python");

    // aft_eject_position "0.0 -19.0 -77.0"
    expect(aftEjectPosition).toEqual(vec(0, -19, 77));
  });

  it.each<[string, Partial<FlightRecord>]>([
    ["has none", {}],
    ["is not finite", { aftEjectPosition: [0, Number.NaN, 1] }],
  ])(
    "should carry no point, and keep the other stats, when the record %s",
    (_, point) => {
      const table = flightTableFrom([{ ...RECORD, ...point }]);

      const stats = statsFor(table, RECORD.key);

      expect(stats).not.toHaveProperty("aftEjectPosition");
      expect(stats.maxFlightSpeed).toBe(RECORD.maxFlightSpeed);
    },
  );
});

// Helpers

const { system } = laveFixture();
const COMMODITIES = commoditiesFixture();
const FLIGHT = realNpcFlightTable();

/** The debris content of Lave, with the hulls' compiled boxes. */
const CONTENT: DebrisContent = {
  ...debrisFixtureWithBoxes(),
  goods: COMMODITIES,
  market: generateMarket(
    system,
    COMMODITIES,
    marketSeedForSystem(system.id),
  ).goods.map((good) => ({ key: good.key, quantity: good.stock })),
};

const FACTS: NpcStepFacts = { flight: FLIGHT, debris: CONTENT };

const PLAYER = playerInFlight();

const RECORD: FlightRecord = {
  key: "freighter",
  maxFlightSpeed: 200,
  maxFlightRoll: 2,
  maxFlightPitch: 1,
  thrust: 20,
  mass: 5_000,
  forwardWeapon: "EQ_WEAPON_PULSE_LASER",
};

function factsWith(debris: DebrisContent): NpcStepFacts {
  return { flight: realNpcFlightTable(), debris };
}

/** A Cobra Mk III trader at rest, 5 km ahead of the player, without an AI. */
function spawnTrader(world: World, cargo: number): Entity {
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey: "cobra3-trader",
      scanClass: "CLASS_NEUTRAL",
      position: add(FAR, vec(0, 0, -5_000)),
      orientation: identity(),
      radius: 72,
      maxEnergy: 256,
      cargo,
      role: "trader",
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

/** A pirate 3 km beside the trader. */
function spawnPirate(world: World): Entity {
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey: "mamba",
      scanClass: "CLASS_NEUTRAL",
      position: add(FAR, vec(3_000, 0, -5_000)),
      orientation: identity(),
      radius: 30,
      maxEnergy: 85,
      ai: createPriorityAi("pirate", 0),
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

function tryDump(
  world: World,
  trader: Entity,
  facts: NpcStepFacts | undefined,
): Entity | undefined {
  return dumpOneNpcPod(world, trader, 9, facts, () => sceneView(world));
}

/** One dump that must succeed. */
function dump(
  world: World,
  trader: Entity,
  facts: NpcStepFacts = FACTS,
): Entity {
  const pod = tryDump(world, trader, facts);
  if (pod === undefined) throw new Error("nothing was dumped");
  return pod;
}

function contentsOf(pod: Entity): { commodity: string; amount: number } {
  return { commodity: pod.podCommodity, amount: pod.podAmount };
}

/** Add pods far away until `world` holds `count` live entities. */
function fillTo(world: World, count: number): void {
  while (world.store.live.length < count) {
    spawnPiece(world, vec(100_000 + 1_000 * world.store.live.length, 0, 0));
  }
}

function expectClose(actual: Vec3, expected: Vec3): void {
  for (const axis of ["x", "y", "z"] as const) {
    expect(actual[axis], axis).toBeCloseTo(expected[axis], 3);
  }
}
