// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * `capsuleNearPlayer` (plan 32-13, D-13): the first-use hint's trigger, a
 * boolean the app reads each frame so no entity id leaves the simulation. A
 * live escape capsule counts inside the scanner's 25,600 m (Oolite's
 * `SCANNER_MAX_RANGE`); a capsule in tow, a dead one, a hulk and a cargo pod do
 * not.
 */

import { describe, expect, it } from "vitest";

import { scoopIn } from "../../../src/sim/combat/scoop.js";
import { identity, vec } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import {
  ESCAPE_CAPSULE_KEY,
  capsuleNearPlayer,
  spawnCapsule,
} from "../../../src/sim/world/capsule.js";
import type { CapsuleModel } from "../../../src/sim/world/capsule.js";
import type { CrewRecord } from "../../../src/sim/world/crew.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import { NO_ENTITY, PLAYER_ID } from "../../../src/sim/world/ids.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";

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
  legalStatus: 0,
  insuranceCredits: 125,
};

const PLAYER_AT = vec(1_000, -2_000, 3_000);

/** A point `metres` from the player along a slanted axis. */
function awayFromPlayer(metres: number): Vec3 {
  const axis = vec(2 / 3, -1 / 3, 2 / 3);
  return vec(
    PLAYER_AT.x + axis.x * metres,
    PLAYER_AT.y + axis.y * metres,
    PLAYER_AT.z + axis.z * metres,
  );
}

function capsuleAt(world: World, position: Vec3): Entity {
  const id = spawnCapsule(world, MODEL, {
    position,
    orientation: identity(),
    velocity: vec(0, 0, 0),
    tick: 0,
    crew: CREW,
    ownerId: NO_ENTITY,
    temperature: 0,
    ai: null,
  });
  const entity = world.store.get(id);
  if (entity === undefined) throw new Error("the capsule was refused");
  return entity;
}

function spawnOther(
  world: World,
  init: {
    readonly kind: "ship" | "cargo";
    readonly specKey: string;
    readonly hulk?: boolean;
  },
  position: Vec3,
): void {
  const result = spawnEntity(
    world,
    {
      kind: init.kind,
      specKey: init.specKey,
      scanClass: init.kind === "cargo" ? "CLASS_CARGO" : "CLASS_NEUTRAL",
      position,
      orientation: identity(),
      radius: 20,
      ai: null,
      ...(init.kind === "ship" ? { maxEnergy: 100 } : {}),
      ...(init.hulk === true ? { hulk: true } : {}),
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
}

describe("capsuleNearPlayer", () => {
  it("is true for a live capsule inside 25,600 m and false beyond it", () => {
    const near = createWorld(11);
    capsuleAt(near, awayFromPlayer(25_599));
    expect(capsuleNearPlayer(near, PLAYER_AT)).toBe(true);

    const far = createWorld(11);
    capsuleAt(far, awayFromPlayer(25_601));
    expect(capsuleNearPlayer(far, PLAYER_AT)).toBe(false);
  });

  it("reads the position it is given, not the world's player entity", () => {
    const world = createWorld(11);
    capsuleAt(world, awayFromPlayer(100));
    expect(capsuleNearPlayer(world, PLAYER_AT)).toBe(true);
    expect(capsuleNearPlayer(world, awayFromPlayer(60_000))).toBe(false);
  });

  it("is false for a capsule that is in tow", () => {
    const world = createWorld(11);
    const capsule = capsuleAt(world, awayFromPlayer(500));
    expect(capsuleNearPlayer(world, PLAYER_AT)).toBe(true);
    scoopIn(world, capsule, PLAYER_ID, () => undefined);
    expect(capsuleNearPlayer(world, PLAYER_AT)).toBe(false);
  });

  it("is false for a dead capsule", () => {
    const world = createWorld(11);
    const capsule = capsuleAt(world, awayFromPlayer(500));
    capsule.dead = true;
    expect(capsuleNearPlayer(world, PLAYER_AT)).toBe(false);
  });

  it("is false for a hulk and for a cargo pod, which are not capsules", () => {
    const world = createWorld(11);
    spawnOther(
      world,
      { kind: "ship", specKey: "cobra3-trader", hulk: true },
      awayFromPlayer(500),
    );
    spawnOther(
      world,
      { kind: "cargo", specKey: "barrel" },
      awayFromPlayer(600),
    );
    expect(capsuleNearPlayer(world, PLAYER_AT)).toBe(false);
  });

  it("finds a near capsule among far entities", () => {
    const world = createWorld(11);
    capsuleAt(world, awayFromPlayer(90_000));
    capsuleAt(world, awayFromPlayer(30_000));
    expect(capsuleNearPlayer(world, PLAYER_AT)).toBe(false);
    capsuleAt(world, awayFromPlayer(2_000));
    expect(capsuleNearPlayer(world, PLAYER_AT)).toBe(true);
  });

  it("is false with no world", () => {
    expect(capsuleNearPlayer(undefined, PLAYER_AT)).toBe(false);
  });
});
