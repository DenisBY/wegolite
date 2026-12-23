// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * An NPC dumps a salvaged escape capsule (D-10, plan 32-11): its `dumpCargo`
 * throws the front of its hold out through `dumpCargoItem:` and `dumpItem:`'s
 * crew branch (`ShipEntity.m:10885-10988`, pin 7437f22), so a capsule it
 * scooped flies again with the same crew, a fresh AI and itself as owner, as
 * the player's jettison does.
 *
 * The expected eject point is worked out by hand from the Cobra's numbers in
 * `shipdata.plist` and its model's bounding box, as a literal.
 */

import { describe, expect, it } from "vitest";

import { createShuttleAi } from "../../../src/sim/ai/priority.js";
import type { HoldPod } from "../../../src/sim/economy/cargo.js";
import { add, identity, sub, vec } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import type { NpcStepFacts } from "../../../src/sim/npc/stats.js";
import { ESCAPE_CAPSULE_KEY } from "../../../src/sim/world/capsule.js";
import type { CapsuleModel } from "../../../src/sim/world/capsule.js";
import type { CrewRecord } from "../../../src/sim/world/crew.js";
import type { DebrisContent } from "../../../src/sim/world/debris.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import { NO_ENTITY } from "../../../src/sim/world/ids.js";
import { scheduleNpcDump } from "../../../src/sim/world/npc-dump.js";
import { currentHold } from "../../../src/sim/world/npc-hold.js";
import { hashWorld } from "../../../src/sim/world/serialize.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { debrisFixtureWithBoxes } from "../../helpers/debris-fixture.js";
import { sceneView } from "../../helpers/jettison-scenario.js";
import { realNpcFlightTable } from "../../helpers/npc-flight.js";
import { FAR, playerInFlight } from "../../helpers/scoop-scenario.js";

describe("a pirate that dumps a salvaged escape capsule", () => {
  it("should launch it again as an escape capsule with a copy of its crew, a fresh shuttle AI and no owner", () => {
    // Arrange
    const world = createWorld(24);
    const pirate = spawnPirate(world, [CAPSULE_ENTRY, FOOD]);
    const entry = pirate.holdScooped[0];

    // Act
    dumpOne(world, pirate, WITH_CAPSULE);

    // Assert
    const capsule = onlyReleased(world, pirate);
    expect(capsule).toMatchObject({
      kind: "ship",
      specKey: ESCAPE_CAPSULE_KEY,
      scanClass: "CLASS_CARGO",
      crew: CREW,
      ownerId: NO_ENTITY,
      podCommodity: "slaves",
      podAmount: 1,
      ai: createShuttleAi(TICK + 1),
    });
    expect(capsule.crew).not.toBe(entry?.crew);
    expect(world.podEjections).toEqual([
      {
        kind: "podEjected",
        pod: capsule.id,
        owner: pirate.id,
        commodity: "slaves",
      },
    ]);
    expect(currentHold(world, pirate, WITH_CAPSULE)).toEqual([FOOD]);
  });

  it("should give it its launch point as its destination", () => {
    const world = createWorld(24);
    const pirate = spawnPirate(world, [CAPSULE_ENTRY]);

    dumpOne(world, pirate, WITH_CAPSULE);

    // A relaunched capsule keeps its launch point (FIDELITY E-455); an
    // abandoned ship's own capsule gets the witchpoint.
    const capsule = onlyReleased(world, pirate);
    expect(capsule.nav.destination).toEqual(capsule.position);
  });

  it("should start it at the eject point pushed clear of the hull by the capsule's radius", () => {
    const world = createWorld(24);
    const pirate = spawnPirate(world, [CAPSULE_ENTRY]);

    dumpOne(world, pirate, WITH_CAPSULE);

    // aft_eject_position "0.0 -13.25 -23.8" lies inside the Cobra's box grown
    // by the capsule's radius of 5.8928 m, and three steps of that radius along
    // its direction (0, -0.48642, 0.87372) are the first to leave it below, at
    // y = -13.25 - 3 x 2.86641 and z = 23.8 + 3 x 5.14871.
    const capsule = onlyReleased(world, pirate);
    expectClose(
      sub(capsule.position, pirate.position),
      vec(0, -21.8492, 39.2461),
    );
  });

  it("should do nothing and keep the entry when the content has no capsule model", () => {
    const world = createWorld(24);
    const pirate = spawnPirate(world, [CAPSULE_ENTRY, FOOD]);
    const player = playerInFlight();
    const before = hashWorld(player, world);

    dumpOne(world, pirate, CONTENT);

    expect(hashWorld(player, world)).toBe(before);
    expect(world.store.live).toEqual([pirate]);
    expect(currentHold(world, pirate, CONTENT)).toEqual([CAPSULE_ENTRY, FOOD]);
  });
});

describe("a pirate that dumps a crewless pod with the capsule model in the content", () => {
  it("should throw the same cargo pod as without the capsule model", () => {
    const withModel = createWorld(24);
    const without = createWorld(24);
    const pirateWith = spawnPirate(withModel, [FOOD, CAPSULE_ENTRY]);
    const pirateWithout = spawnPirate(without, [FOOD, CAPSULE_ENTRY]);
    const player = playerInFlight();

    dumpOne(withModel, pirateWith, WITH_CAPSULE);
    dumpOne(without, pirateWithout, CONTENT);

    expect(onlyReleased(withModel, pirateWith)).toMatchObject({
      kind: "cargo",
      podCommodity: "food",
    });
    expect(hashWorld(player, withModel)).toBe(hashWorld(player, without));
    expect(withModel.podEjections).toEqual(without.podEjections);
  });
});

// Helpers

/** The tick of the dump. */
const TICK = 9;

/** The compiled capsule's facts (`tests/contract/capsule-model.test.ts` pins them). */
const MODEL: CapsuleModel = {
  key: ESCAPE_CAPSULE_KEY,
  mass: 618.8812255859375,
  radius: 5.892836570739746,
  maxEnergy: 25,
  energyRechargeRate: 2,
  heatInsulation: 1,
  scanClass: "CLASS_CARGO",
  thrust: 5,
  maxSpeed: 50,
};

const CREW: CrewRecord = {
  seed: [1, 2, 3, 4, 5, 6],
  originSystem: 7,
  legalStatus: 12,
  insuranceCredits: 250,
};

/** A salvaged capsule in the hold: one tonne of slaves with its crew. */
const CAPSULE_ENTRY: HoldPod = { commodity: "slaves", amount: 1, crew: CREW };

const FOOD: HoldPod = { commodity: "food", amount: 1 };

const CONTENT: DebrisContent = debrisFixtureWithBoxes();

const WITH_CAPSULE: DebrisContent = { ...CONTENT, capsule: MODEL };

/** A pirate Cobra at rest 5 km ahead of the player, holding `hold` (scooped). */
function spawnPirate(world: World, hold: readonly HoldPod[]): Entity {
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey: "cobra3-pirate",
      scanClass: "CLASS_NEUTRAL",
      position: add(FAR, vec(0, 0, -5_000)),
      orientation: identity(),
      radius: 40,
      maxEnergy: 256,
      role: "pirate",
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  result.entity.holdScooped = hold.map((pod) => ({ ...pod }));
  return result.entity;
}

/** One call of the pirate's `dumpCargo(1)` at `TICK` with `debris`. */
function dumpOne(world: World, pirate: Entity, debris: DebrisContent): void {
  const facts: NpcStepFacts = { flight: realNpcFlightTable(), debris };
  scheduleNpcDump(world, pirate, 1, TICK, facts, () => sceneView(world));
}

/** The one entity besides the pirate. */
function onlyReleased(world: World, pirate: Entity): Entity {
  const others = world.store.live.filter((entity) => entity !== pirate);
  const [only, ...rest] = others;
  if (only === undefined || rest.length > 0) {
    throw new Error("expected one released entity");
  }
  return only;
}

function expectClose(actual: Vec3, expected: Vec3): void {
  for (const axis of ["x", "y", "z"] as const) {
    expect(actual[axis], axis).toBeCloseTo(expected[axis], 3);
  }
}
