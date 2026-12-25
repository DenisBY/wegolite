// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * A missile launch asked for by ordinals (Phase 35, plan 35-08): which ship a
 * number names, and what queues nothing.
 */

import { describe, expect, it } from "vitest";

import { TEST_CAPSULE_CREWS } from "../../../src/sim/ai/test-spawn.js";
import type { FlightMode } from "../../../src/sim/flight/state.js";
import { add, vec } from "../../../src/sim/math.js";
import {
  ESCAPE_CAPSULE_KEY,
  spawnCapsule,
} from "../../../src/sim/world/capsule.js";
import type { CapsuleModel } from "../../../src/sim/world/capsule.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import {
  MAX_ENTITIES,
  NO_ENTITY,
  PLAYER_ID,
} from "../../../src/sim/world/ids.js";
import { requestMissileLaunch } from "../../../src/sim/world/missile-launch.js";
import { requestLaunchByOrdinal } from "../../../src/sim/world/missile-launch-ordinal.js";
import { hashWorld } from "../../../src/sim/world/serialize.js";
import { killEntity, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { launchAndStep, missileWorld } from "../../helpers/missile-scenario.js";
import type { MissileScene } from "../../helpers/missile-scenario.js";
import { FAR, spawnPiece } from "../../helpers/scoop-scenario.js";
import { hullRadius, spawnShip } from "../npc/world-support.js";

/** The capsule's record values, the mass and the radius rounded. */
const CAPSULE: CapsuleModel = {
  key: ESCAPE_CAPSULE_KEY,
  mass: 618.88,
  radius: 5.8928,
  maxEnergy: 25,
  energyRechargeRate: 2,
  heatInsulation: 1,
  scanClass: "CLASS_CARGO",
  thrust: 5,
  maxSpeed: 50,
};

/** A parked Viper `x` metres beside the player. */
const viperAt = (world: World, x: number): Entity =>
  spawnShip(world, {
    specKey: "viper",
    position: add(FAR, vec(x, 0, 0)),
    radius: hullRadius("viper"),
  });

/** The player in flight and three Vipers, in ascending id order. */
function threeShips(): {
  scene: MissileScene;
  ships: readonly [Entity, Entity, Entity];
} {
  const scene = missileWorld();
  const { world } = scene;
  return {
    scene,
    ships: [
      viperAt(world, 1_000),
      viperAt(world, 2_000),
      viperAt(world, 3_000),
    ],
  };
}

describe("requestLaunchByOrdinal", () => {
  it("should queue one request from the first live ship at the second", () => {
    const { scene, ships } = threeShips();

    const queued = requestLaunchByOrdinal(
      scene.world,
      scene.player,
      0,
      1,
      "EQ_MISSILE",
    );

    expect(queued).toBe(true);
    expect(scene.world.missileLaunches).toEqual([
      {
        launcherId: ships[0].id,
        targetId: ships[1].id,
        missileKey: "EQ_MISSILE",
      },
    ]);
  });

  it.each([
    ["as the launcher", "player", 2],
    ["as the target", 2, "player"],
  ] as const)("should name the player %s", (_name, launcher, target) => {
    const { scene, ships } = threeShips();
    const idOf = (ship: number | "player") =>
      ship === "player" ? PLAYER_ID : ships[2].id;

    expect(
      requestLaunchByOrdinal(
        scene.world,
        scene.player,
        launcher,
        target,
        "EQ_HARDENED_MISSILE",
      ),
    ).toBe(true);

    expect(scene.world.missileLaunches).toEqual([
      {
        launcherId: idOf(launcher),
        targetId: idOf(target),
        missileKey: "EQ_HARDENED_MISSILE",
      },
    ]);
  });

  it("should count neither a hulk, a capsule, a wreck, a pod, a missile nor a dead ship", () => {
    // Arrange: ids ascend in the order of the spawns.
    const scene = missileWorld();
    const { world, player } = scene;
    const first = viperAt(world, 1_000);
    viperAt(world, 5_000).hulk = true;
    const [crew] = TEST_CAPSULE_CREWS;
    if (crew === undefined) throw new Error("no test crew");
    const capsule = spawnCapsule(world, CAPSULE, {
      position: add(FAR, vec(0, 7_000, 0)),
      orientation: first.orientation,
      velocity: vec(0, 0, 0),
      tick: 0,
      crew,
      ownerId: NO_ENTITY,
      temperature: 60,
      ai: null,
    });
    expect(world.store.get(capsule)?.kind).toBe("ship");
    const wreck = spawnEntity(
      world,
      {
        kind: "wreckage",
        specKey: "wreckage",
        scanClass: "CLASS_NO_DRAW",
        position: add(FAR, vec(0, 5_000, 0)),
        orientation: first.orientation,
        radius: 10,
      },
      0,
    );
    if (!wreck.ok) throw new Error(`wreck refused: ${wreck.reason}`);
    spawnPiece(world, vec(0, 6_000, 0));
    launchAndStep(scene, {
      launcherId: PLAYER_ID,
      targetId: first.id,
      missileKey: "EQ_MISSILE",
    });
    const dead = viperAt(world, 2_000);
    const second = viperAt(world, 3_000);
    killEntity(world, dead.id);
    const third = viperAt(world, 4_000);

    // Act
    requestLaunchByOrdinal(world, player, 1, 2, "EQ_MISSILE");

    // Assert
    expect(world.missileLaunches).toEqual([
      {
        launcherId: second.id,
        targetId: third.id,
        missileKey: "EQ_MISSILE",
      },
    ]);
    expect(requestLaunchByOrdinal(world, player, 0, 3, "EQ_MISSILE")).toBe(
      false,
    );
  });

  it.each([
    ["the same ship twice", 1, 1],
    ["the player twice", "player", "player"],
    ["a negative launcher", -1, 0],
    ["a negative target", 0, -1],
    ["a fractional ordinal", 0.5, 1],
    ["a launcher past the last ship", 3, 0],
    ["a target past the last ship", 0, 3],
    ["no number", Number.NaN, 0],
    ["an infinite ordinal", 0, Number.POSITIVE_INFINITY],
  ] as const)(
    "should answer false and change nothing for %s",
    (_name, launcher, target) => {
      const { scene } = threeShips();
      const { world, player } = scene;
      const before = hashWorld(player, world);

      expect(
        requestLaunchByOrdinal(world, player, launcher, target, "EQ_MISSILE"),
      ).toBe(false);

      expect(world.missileLaunches).toEqual([]);
      expect(hashWorld(player, world)).toBe(before);
    },
  );

  it("should answer false in a world without a ship", () => {
    const { world, player } = missileWorld();

    expect(
      requestLaunchByOrdinal(world, player, "player", 0, "EQ_MISSILE"),
    ).toBe(false);

    expect(world.missileLaunches).toEqual([]);
  });

  it.each<FlightMode>(["docked", "launching", "dead", "escapePod"])(
    "should queue nothing while the player is %s",
    (mode) => {
      const { scene } = threeShips();
      scene.player.mode = mode;

      expect(
        requestLaunchByOrdinal(scene.world, scene.player, 0, 1, "EQ_MISSILE"),
      ).toBe(false);

      expect(scene.world.missileLaunches).toEqual([]);
    },
  );

  it("should answer false when the queue takes no further request", () => {
    const { scene, ships } = threeShips();
    for (let i = 0; i < MAX_ENTITIES; i += 1) {
      requestMissileLaunch(scene.world, {
        launcherId: ships[0].id,
        targetId: ships[1].id,
        missileKey: "EQ_MISSILE",
      });
    }

    expect(
      requestLaunchByOrdinal(scene.world, scene.player, 0, 1, "EQ_MISSILE"),
    ).toBe(false);

    expect(scene.world.missileLaunches).toHaveLength(MAX_ENTITIES);
  });
});
