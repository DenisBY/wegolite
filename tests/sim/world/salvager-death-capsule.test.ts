// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * A salvager destroyed with a scooped escape capsule in its hold (D-10, plan
 * 32-11): Oolite's `releaseCargoPodsDebris` (`ShipEntity.m:7814-7879`, pin
 * 7437f22) releases the capsule entity itself at the scatter position,
 * velocity and random orientation of any surviving entry, sets `CLASS_CARGO`,
 * restores its AI and makes it its own owner (`:7863-7873`). Wegolite keeps the
 * crew on the hold entry, so the release rebuilds the capsule ship from the
 * same draws a pod of slaves would have taken.
 */

import { describe, expect, it } from "vitest";

import { createShuttleAi } from "../../../src/sim/ai/priority.js";
import type { HoldPod } from "../../../src/sim/economy/cargo.js";
import type { SimEvent } from "../../../src/sim/events.js";
import { identity, vec } from "../../../src/sim/math.js";
import { ESCAPE_CAPSULE_KEY } from "../../../src/sim/world/capsule.js";
import type { CapsuleModel } from "../../../src/sim/world/capsule.js";
import type { CrewRecord } from "../../../src/sim/world/crew.js";
import type { DebrisContent } from "../../../src/sim/world/debris.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import { NO_ENTITY, PLAYER_ID } from "../../../src/sim/world/ids.js";
import { killShip } from "../../../src/sim/world/kill.js";
import { serializeEntity } from "../../../src/sim/world/serialize.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { debrisFixtureWithBoxes } from "../../helpers/debris-fixture.js";

describe("a salvager destroyed with a scooped escape capsule in its hold", () => {
  it("should release the capsule as a flying escape capsule with a copy of its crew, a fresh shuttle AI and no owner", () => {
    // Arrange
    const { world, salvager } = scene([CAPSULE_ENTRY, FOOD]);
    const entry = salvager.holdScooped[0];

    // Act
    killShip(world, salvager.id, PLAYER_ID, [], {
      tick: TICK,
      content: WITH_CAPSULE,
    });

    // Assert
    const capsules = released(world).filter(
      (entity) => entity.specKey === ESCAPE_CAPSULE_KEY,
    );
    expect(capsules).toHaveLength(1);
    expect(capsules[0]).toMatchObject({
      kind: "ship",
      scanClass: "CLASS_CARGO",
      crew: CREW,
      ownerId: NO_ENTITY,
      podCommodity: "slaves",
      podAmount: 1,
      ai: createShuttleAi(TICK + 1),
      spawnTick: TICK,
    });
    expect(capsules[0]?.crew).not.toBe(entry?.crew);
    expect(
      released(world).filter(
        (entity) => entity.kind === "cargo" && entity.podCommodity === "slaves",
      ),
    ).toEqual([]);
  });

  it("should give the capsule its launch point as its destination", () => {
    const { world, salvager } = scene([CAPSULE_ENTRY, FOOD]);

    killShip(world, salvager.id, PLAYER_ID, [], {
      tick: TICK,
      content: WITH_CAPSULE,
    });

    // A relaunched capsule keeps its launch point (FIDELITY E-455); an
    // abandoned ship's own capsule gets the witchpoint.
    const capsules = released(world).filter(
      (entity) => entity.specKey === ESCAPE_CAPSULE_KEY,
    );
    expect(capsules).toHaveLength(1);
    expect(capsules[0]?.nav.destination).toEqual(capsules[0]?.position);
  });

  it("should put the capsule where the pod of slaves would have been, and every other piece where it was", () => {
    // Arrange: the same death with and without the capsule model.
    const asCapsule = scene([CAPSULE_ENTRY, FOOD]);
    const asPod = scene([CAPSULE_ENTRY, FOOD]);

    // Act
    killShip(asCapsule.world, asCapsule.salvager.id, PLAYER_ID, [], {
      tick: TICK,
      content: WITH_CAPSULE,
    });
    killShip(asPod.world, asPod.salvager.id, PLAYER_ID, [], {
      tick: TICK,
      content: CONTENT,
    });

    // Assert: the pod of slaves survived its draw, so the capsule took its
    // place; the blast pushes each body by its own mass, so only the pose is
    // compared for that one piece.
    const capsules = released(asCapsule.world);
    const pods = released(asPod.world);
    expect(capsules.map((e) => e.id)).toEqual(pods.map((e) => e.id));
    const index = pods.findIndex((e) => e.podCommodity === "slaves");
    expect(index).toBeGreaterThanOrEqual(0);
    expect(pods[index]?.kind).toBe("cargo");
    expect(capsules[index]?.specKey).toBe(ESCAPE_CAPSULE_KEY);
    expect(capsules[index]?.position).toEqual(pods[index]?.position);
    expect(capsules[index]?.orientation).toEqual(pods[index]?.orientation);
    const others = (list: readonly Entity[]): string[] =>
      list.filter((_, i) => i !== index).map(serializeEntity);
    expect(others(capsules)).toEqual(others(pods));
    expect(pods.some((e) => e.podCommodity === "food")).toBe(true);
    expect(asCapsule.salvager.rng).toEqual(asPod.salvager.rng);
  });

  it("should give the capsule the pod's scatter velocity when there is no blast", () => {
    // Arrange: a hull without a usable mass has no blast and no wreckage.
    const massless = withHullMass(Number.NaN);
    const asCapsule = scene([CAPSULE_ENTRY]);
    const asPod = scene([CAPSULE_ENTRY]);

    // Act
    killShip(asCapsule.world, asCapsule.salvager.id, PLAYER_ID, [], {
      tick: TICK,
      content: { ...massless, capsule: MODEL },
    });
    killShip(asPod.world, asPod.salvager.id, PLAYER_ID, [], {
      tick: TICK,
      content: massless,
    });

    // Assert
    const [capsule] = released(asCapsule.world);
    const [pod] = released(asPod.world);
    expect(pod?.podCommodity).toBe("slaves");
    expect(capsule?.specKey).toBe(ESCAPE_CAPSULE_KEY);
    expect(capsule?.velocity).toEqual(pod?.velocity);
    expect(capsule?.position).toEqual(pod?.position);
  });

  it("should release the entry as a pod of slaves when the content has no capsule model", () => {
    const { world, salvager } = scene([CAPSULE_ENTRY, FOOD]);

    killShip(world, salvager.id, PLAYER_ID, [], {
      tick: TICK,
      content: CONTENT,
    });

    expect(
      released(world).some((entity) => entity.specKey === ESCAPE_CAPSULE_KEY),
    ).toBe(false);
    expect(
      released(world).filter((entity) => entity.podCommodity === "slaves"),
    ).toMatchObject([{ kind: "cargo", podAmount: 1 }]);
  });
});

describe("a salvager destroyed with a crewless hold", () => {
  it("should release exactly the same pieces whether or not the content has a capsule model", () => {
    const withModel = scene([FOOD, GOLD, FOOD]);
    const without = scene([FOOD, GOLD, FOOD]);
    const withEvents: SimEvent[] = [];
    const withoutEvents: SimEvent[] = [];

    killShip(withModel.world, withModel.salvager.id, PLAYER_ID, withEvents, {
      tick: TICK,
      content: WITH_CAPSULE,
    });
    killShip(without.world, without.salvager.id, PLAYER_ID, withoutEvents, {
      tick: TICK,
      content: CONTENT,
    });

    expect(released(withModel.world).map(serializeEntity)).toEqual(
      released(without.world).map(serializeEntity),
    );
    expect(released(withModel.world).length).toBeGreaterThan(0);
    expect(withEvents).toEqual(withoutEvents);
  });
});

// Helpers

/**
 * The world seed of the scenes: with it the salvager's survival draws keep
 * both of its first two entries (checked by the second case).
 */
const SEED = 24;

/** The tick of the death. */
const TICK = 4_000;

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

/** A scooped capsule in the hold: one tonne of slaves with its crew. */
const CAPSULE_ENTRY: HoldPod = { commodity: "slaves", amount: 1, crew: CREW };

const FOOD: HoldPod = { commodity: "food", amount: 1 };
const GOLD: HoldPod = { commodity: "gold", amount: 7 };

const CONTENT: DebrisContent = debrisFixtureWithBoxes();

const WITH_CAPSULE: DebrisContent = { ...CONTENT, capsule: MODEL };

/** The content with the salvager's hull mass set to `mass`. */
function withHullMass(mass: number): DebrisContent {
  const hulls = new Map(CONTENT.hulls);
  const hull = hulls.get(SALVAGER_KEY);
  if (hull === undefined) throw new Error("no hull for the salvager");
  hulls.set(SALVAGER_KEY, { ...hull, mass });
  return { ...CONTENT, hulls };
}

const SALVAGER_KEY = "cobra3-pirate";

/** A pirate Cobra holding `hold` (scooped, nothing from its spawn), alone. */
function scene(hold: readonly HoldPod[]): { world: World; salvager: Entity } {
  const world = createWorld(SEED);
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey: SALVAGER_KEY,
      scanClass: "CLASS_NEUTRAL",
      position: vec(1e6, 0, 0),
      orientation: identity(),
      radius: 40,
      maxEnergy: 256,
      role: "pirate",
      velocity: vec(3, -2, 40),
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  const salvager = result.entity;
  salvager.holdScooped = hold.map((pod) => ({ ...pod }));
  return { world, salvager };
}

/** Every live entity but the dead salvager, in spawn order. */
function released(world: World): Entity[] {
  return world.store.live.filter((entity) => !entity.dead);
}
