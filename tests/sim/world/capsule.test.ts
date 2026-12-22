// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The escape capsule's spawn primitive and the `?test=1` capsule seam (plan
 * 32-04, AI-17): what a spawned capsule is, the debris gate it asks first,
 * which entities `isEscapeCapsule` takes for one, and where the test hook puts
 * its capsules with which crews.
 */

import { describe, expect, it } from "vitest";

import {
  MAX_TEST_PODS,
  TEST_CAPSULE_CREWS,
  TEST_POD_DISTANCE,
  TEST_POD_SPACING,
  spawnTestCapsules,
} from "../../../src/sim/ai/test-spawn.js";
import { identity, quat, vec } from "../../../src/sim/math.js";
import type { Quat, Vec3 } from "../../../src/sim/math.js";
import {
  ESCAPE_CAPSULE_KEY,
  isEscapeCapsule,
  spawnCapsule,
} from "../../../src/sim/world/capsule.js";
import type {
  CapsuleModel,
  CapsuleSpawnInit,
} from "../../../src/sim/world/capsule.js";
import type { CrewRecord } from "../../../src/sim/world/crew.js";
import { DEBRIS_ENTITY_LIMIT } from "../../../src/sim/world/debris.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import { NO_ENTITY, PLAYER_ID } from "../../../src/sim/world/ids.js";
import {
  createWorld,
  liveEntityCount,
  spawnEntity,
} from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";

const WORLD_SEED = 0x5eed_0032;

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

function init(overrides: Partial<CapsuleSpawnInit> = {}): CapsuleSpawnInit {
  return {
    position: vec(100, 200, 300),
    orientation: identity(),
    velocity: vec(1, -2, 3),
    tick: 40,
    crew: CREW,
    ownerId: 101,
    temperature: 80,
    ai: null,
    ...overrides,
  };
}

function entityOf(world: World, id: number): Entity {
  const entity = world.store.live.find((e) => e.id === id);
  if (entity === undefined) throw new Error(`no entity ${String(id)}`);
  return entity;
}

/** Spawn `count` inert fillers far from everything. */
function fill(world: World, count: number): void {
  for (let i = 0; i < count; i += 1) {
    const result = spawnEntity(
      world,
      {
        kind: "cargo",
        specKey: "filler",
        scanClass: "CLASS_CARGO",
        position: vec(-1e6, 1000 * (i + 1), 0),
        orientation: identity(),
        radius: 1,
        ai: null,
      },
      0,
    );
    if (!result.ok) throw new Error(`filler refused: ${result.reason}`);
  }
}

/** The world's observable size: live entities and the next id. */
function footprint(world: World): readonly [number, number] {
  return [liveEntityCount(world), world.store.nextId];
}

describe("spawnCapsule", () => {
  it("spawns a live capsule ship from the model with the caller's crew, owner, pose, velocity, temperature and AI", () => {
    const world = createWorld(WORLD_SEED);
    const id = spawnCapsule(world, MODEL, init());
    expect(id).not.toBe(NO_ENTITY);
    const capsule = entityOf(world, id);
    expect(capsule).toMatchObject({
      kind: "ship",
      dead: false,
      specKey: ESCAPE_CAPSULE_KEY,
      role: ESCAPE_CAPSULE_KEY,
      scanClass: "CLASS_CARGO",
      radius: MODEL.radius,
      energy: 25,
      maxEnergy: 25,
      energyRechargeRate: 2,
      podCommodity: "slaves",
      podAmount: 1,
      ownerId: 101,
      temperature: 80,
      ai: null,
      spawnTick: 40,
      hulk: false,
    });
    expect(capsule.position).toEqual(vec(100, 200, 300));
    expect(capsule.velocity).toEqual(vec(1, -2, 3));
    expect(capsule.crew).toEqual(CREW);
    expect(capsule.crew).not.toBe(CREW);
  });

  it("starts with the witchpoint as its destination, not the point it was launched at", () => {
    // Oolite sets no `_destination` for a launched capsule (`ShipEntity.h:192`;
    // `launchPodWithCrew:`, `ShipEntity.m:2047-2072`), so it is the zero vector.
    const world = createWorld(WORLD_SEED);
    const capsule = entityOf(world, spawnCapsule(world, MODEL, init()));
    expect(capsule.nav.destination).toEqual(vec(0, 0, 0));
  });

  it("refuses at the debris gate and leaves the world unchanged", () => {
    const world = createWorld(WORLD_SEED);
    fill(world, Math.ceil(DEBRIS_ENTITY_LIMIT));
    const before = footprint(world);
    expect(spawnCapsule(world, MODEL, init())).toBe(NO_ENTITY);
    expect(footprint(world)).toEqual(before);
  });

  it("spawns one below the gate", () => {
    const world = createWorld(WORLD_SEED);
    fill(world, Math.ceil(DEBRIS_ENTITY_LIMIT) - 1);
    expect(spawnCapsule(world, MODEL, init())).not.toBe(NO_ENTITY);
  });

  it("returns NO_ENTITY and changes nothing on any spawnEntity refusal", () => {
    const world = createWorld(WORLD_SEED);
    const before = footprint(world);
    expect(
      spawnCapsule(world, MODEL, init({ position: vec(Number.NaN, 0, 0) })),
    ).toBe(NO_ENTITY);
    expect(spawnCapsule(world, MODEL, init({ temperature: -1 }))).toBe(
      NO_ENTITY,
    );
    expect(footprint(world)).toEqual(before);
  });
});

describe("isEscapeCapsule", () => {
  it("is true for a spawned capsule and false once it is a hulk or dead", () => {
    const world = createWorld(WORLD_SEED);
    const capsule = entityOf(world, spawnCapsule(world, MODEL, init()));
    expect(isEscapeCapsule(capsule)).toBe(true);
    expect(isEscapeCapsule({ ...capsule, hulk: true })).toBe(false);
    expect(isEscapeCapsule({ ...capsule, dead: true })).toBe(false);
  });

  it("is false for a cargo pod and for any other ship", () => {
    const world = createWorld(WORLD_SEED);
    const capsule = entityOf(world, spawnCapsule(world, MODEL, init()));
    expect(
      isEscapeCapsule({ ...capsule, kind: "cargo", specKey: "barrel" }),
    ).toBe(false);
    expect(isEscapeCapsule({ ...capsule, specKey: "viper" })).toBe(false);
    expect(isEscapeCapsule({ ...capsule, kind: "cargo" })).toBe(false);
  });
});

describe("spawnTestCapsules", () => {
  /** A player at (10, 20, 30) turned 90 degrees about y: the nose is along -x. */
  const PLAYER: { position: Vec3; orientation: Quat } = {
    position: vec(10, 20, 30),
    orientation: quat(Math.SQRT1_2, 0, Math.SQRT1_2, 0),
  };

  function capsules(world: World): Entity[] {
    return world.store.live.filter((entity) => isEscapeCapsule(entity));
  }

  it("puts three capsules at rest on the scoop line with the insured, legal and neither crews, no AI", () => {
    const world = createWorld(WORLD_SEED);
    expect(spawnTestCapsules(world, PLAYER, MODEL, 9, 3)).toBe(true);
    const placed = capsules(world);
    expect(placed).toHaveLength(3);
    // The scoop sits 5.5 m below and 25 m ahead of the ship's centre; the
    // nose is -x, the ship's down is -y.
    placed.forEach((capsule, i) => {
      const ahead = 25 + TEST_POD_DISTANCE + i * TEST_POD_SPACING;
      expect(capsule.position.x).toBeCloseTo(10 - ahead, 6);
      expect(capsule.position.y).toBeCloseTo(20 - 5.5, 6);
      expect(capsule.position.z).toBeCloseTo(30, 6);
      expect(capsule.speed).toBe(0);
      expect(capsule.velocity).toEqual(vec(0, 0, 0));
      expect(capsule.orientation).toEqual(PLAYER.orientation);
      expect(capsule.ai).toBeNull();
      expect(capsule.nav.behaviour).toBe("IDLE");
      expect(capsule.ownerId).toBe(NO_ENTITY);
      expect(capsule.temperature).toBe(0);
      expect(capsule.spawnTick).toBe(9);
    });
    expect(
      placed.map(({ crew }) => [crew?.legalStatus, crew?.insuranceCredits]),
    ).toEqual([
      [0, 125],
      [40, 0],
      [0, 0],
    ]);
    expect(placed.map(({ crew }) => crew)).toEqual(TEST_CAPSULE_CREWS);
    for (const crew of TEST_CAPSULE_CREWS) expect(crew.originSystem).toBe(7);
  });

  it("puts them on the line through the ship along the nose with line nose", () => {
    const world = createWorld(WORLD_SEED);
    expect(spawnTestCapsules(world, PLAYER, MODEL, 9, 2, "nose")).toBe(true);
    capsules(world).forEach((capsule, i) => {
      const ahead = TEST_POD_DISTANCE + i * TEST_POD_SPACING;
      expect(capsule.position.x).toBeCloseTo(10 - ahead, 6);
      expect(capsule.position.y).toBeCloseTo(20, 6);
      expect(capsule.position.z).toBeCloseTo(30, 6);
    });
  });

  it.each([0, -1, 1.5, MAX_TEST_PODS + 1, Number.NaN])(
    "spawns nothing for the count %s",
    (count) => {
      const world = createWorld(WORLD_SEED);
      const before = footprint(world);
      expect(spawnTestCapsules(world, PLAYER, MODEL, 9, count)).toBe(false);
      expect(footprint(world)).toEqual(before);
    },
  );

  it("spawns all or none: nothing when the debris gate would refuse the last one", () => {
    const world = createWorld(WORLD_SEED);
    fill(world, Math.ceil(DEBRIS_ENTITY_LIMIT) - 2);
    const before = footprint(world);
    expect(spawnTestCapsules(world, PLAYER, MODEL, 9, 3)).toBe(false);
    expect(footprint(world)).toEqual(before);
    expect(spawnTestCapsules(world, PLAYER, MODEL, 9, 2)).toBe(true);
    expect(capsules(world)).toHaveLength(2);
  });

  it("is not owned by the player", () => {
    const world = createWorld(WORLD_SEED);
    spawnTestCapsules(world, PLAYER, MODEL, 9, 1);
    expect(capsules(world)[0]?.ownerId).not.toBe(PLAYER_ID);
  });
});
