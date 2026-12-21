// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Who is alarmed by a body inside its zone (plan 32-10): `setProximityAlert:`
 * returns early for a ship with no crew (`ShipEntity.m:6116`, "Ships without
 * pilot ... will not get alarmed. (escape-pods have pilots)"). Abandoning a
 * ship clears its crew and makes it a hulk in one step (`abandonShip`,
 * `ShipEntity.m:10834-10838`), so a hulk is never alerted, while a live ship
 * and an escape capsule, which carries the crew, are.
 *
 * Each case offers one body of 5,000 kg and radius 20 at rest 20 m ahead of a
 * ship of radius 10 (zone 2 x 10 + 20 = 40 m), so only the crew gate decides.
 */

import { describe, expect, it } from "vitest";

import { TEST_CAPSULE_CREWS } from "../../../src/sim/ai/test-spawn.js";
import { identity, vec } from "../../../src/sim/math.js";
import { proximityAlertFor } from "../../../src/sim/npc/proximity.js";
import type { ProximityBody } from "../../../src/sim/npc/proximity.js";
import {
  ESCAPE_CAPSULE_KEY,
  spawnCapsule,
} from "../../../src/sim/world/capsule.js";
import type { CapsuleModel } from "../../../src/sim/world/capsule.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import { NO_ENTITY } from "../../../src/sim/world/ids.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";

/** The compiled capsule's facts (`tests/contract/capsule-model.test.ts` pins them). */
const CAPSULE: CapsuleModel = {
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

const OTHER_ID = 77;
const NONE = (): undefined => undefined;

function fail(message: string): never {
  throw new Error(message);
}

/** A ship of radius 10 at the origin, facing -Z. */
function liveShip(): Entity {
  const world = createWorld(1);
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey: "t",
      scanClass: "CLASS_NEUTRAL",
      position: vec(0, 0, 0),
      orientation: identity(),
      radius: 10,
    },
    0,
  );
  if (!result.ok) throw new Error("spawn refused");
  return result.entity;
}

/** The ship as `abandonShip` leaves it: a hulk of `CLASS_CARGO` without crew. */
function hulk(): Entity {
  const entity = liveShip();
  entity.hulk = true;
  entity.scanClass = "CLASS_CARGO";
  return entity;
}

/** An escape capsule with its crew at the origin, facing -Z. */
function capsule(): Entity {
  const world = createWorld(1);
  const id = spawnCapsule(world, CAPSULE, {
    position: vec(0, 0, 0),
    orientation: identity(),
    velocity: vec(0, 0, 0),
    tick: 0,
    crew: TEST_CAPSULE_CREWS[0] ?? fail("no test crew"),
    ownerId: NO_ENTITY,
    temperature: 0,
    ai: null,
  });
  return world.store.get(id) ?? fail("the capsule was refused");
}

/** The alert `self` holds after one heavy body is offered 20 m ahead. */
function alertAfterOffer(self: Entity): number {
  const body: ProximityBody = {
    id: OTHER_ID,
    position: vec(0, 0, -20),
    radius: 20,
  };
  proximityAlertFor(self, 160, body, 5000, NONE);
  return self.steer.proximityAlert;
}

describe("setProximityAlert: the crew gate (ShipEntity.m:6116)", () => {
  it("should alert a live ship to a heavy body inside its zone", () => {
    expect(alertAfterOffer(liveShip())).toBe(OTHER_ID);
  });

  it("should not alert a hulk, which has no crew, to the same body", () => {
    expect(alertAfterOffer(hulk())).toBe(0);
  });

  it("should alert an escape capsule, which carries the crew", () => {
    const pod = capsule();
    expect(pod.hulk).toBe(false);
    expect(alertAfterOffer(pod)).toBe(OTHER_ID);
  });
});
