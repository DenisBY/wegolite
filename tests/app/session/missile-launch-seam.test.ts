// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The browser tests' missile launch (Phase 35, AI-06, CBT-22, plan 35-08): what
 * a page may ask for, and that a request flies through the real drain. The hook
 * around it is tested in `probe-publisher.test.ts`.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  MISSILE_LAUNCH_SEAM_INVALID,
  launchMissileForTest,
} from "../../../src/app/session/missile-launch-seam.js";
import { add, vec } from "../../../src/sim/math.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import { hashWorld } from "../../../src/sim/world/serialize.js";
import {
  missilesOf,
  missileWorld,
  stepMissiles,
} from "../../helpers/missile-scenario.js";
import type { MissileScene } from "../../helpers/missile-scenario.js";
import { FAR } from "../../helpers/scoop-scenario.js";
import { hullRadius, spawnShip } from "../../sim/npc/world-support.js";

/** The player in flight and eight parked Vipers, 1 km apart. */
function eightShips(): { scene: MissileScene; ships: readonly Entity[] } {
  const scene = missileWorld();
  const ships = Array.from({ length: 8 }, (_, i) =>
    spawnShip(scene.world, {
      specKey: "viper",
      position: add(FAR, vec(1_000 * (i + 1), 0, 0)),
      radius: hullRadius("viper"),
    }),
  );
  return { scene, ships };
}

const warn = vi.spyOn(console, "warn");
beforeEach(() => {
  warn.mockReset();
});
afterEach(() => {
  warn.mockReset();
});

describe("launchMissileForTest", () => {
  it.each([
    ["standard", "EQ_MISSILE"],
    ["hardened", "EQ_HARDENED_MISSILE"],
  ] as const)(
    "should queue a %s missile from one ship at another",
    (missile, missileKey) => {
      const { scene, ships } = eightShips();

      expect(
        launchMissileForTest(scene.world, scene.player, {
          launcher: 0,
          target: 1,
          missile,
        }),
      ).toBe(true);

      expect(scene.world.missileLaunches).toEqual([
        { launcherId: ships[0]?.id, targetId: ships[1]?.id, missileKey },
      ]);
      expect(warn).not.toHaveBeenCalled();
    },
  );

  it("should launch four missiles from four ships at four others in one step", () => {
    const { scene, ships } = eightShips();

    for (const i of [0, 1, 2, 3]) {
      expect(
        launchMissileForTest(scene.world, scene.player, {
          launcher: i,
          target: i + 4,
          missile: "standard",
        }),
      ).toBe(true);
    }
    expect(scene.world.missileLaunches).toHaveLength(4);
    stepMissiles(scene, 1);

    expect(
      missilesOf(scene.world).map(({ ownerId, nav }) => [
        ownerId,
        nav.targetId,
      ]),
    ).toEqual([0, 1, 2, 3].map((i) => [ships[i]?.id, ships[i + 4]?.id]));
  });

  it("should fly a missile from the player at a ship and one at the player", () => {
    const { scene } = eightShips();

    for (const [launcher, target] of [
      ["player", 0],
      [1, "player"],
    ]) {
      expect(
        launchMissileForTest(scene.world, scene.player, {
          launcher,
          target,
          missile: "hardened",
        }),
      ).toBe(true);
    }
    stepMissiles(scene, 1);

    expect(missilesOf(scene.world).map(({ specKey }) => specKey)).toEqual([
      "ecm-proof-missile",
      "ecm-proof-missile",
    ]);
  });

  it.each<[string, unknown]>([
    ["no argument", undefined],
    ["null", null],
    ["a text", "standard"],
    ["an empty object", {}],
    ["no launcher", { target: 1, missile: "standard" }],
    ["no target", { launcher: 0, missile: "standard" }],
    ["no missile type", { launcher: 0, target: 1 }],
    ["an unknown type", { launcher: 0, target: 1, missile: "toString" }],
    ["an equipment key", { launcher: 0, target: 1, missile: "EQ_MISSILE" }],
    ["a digit as a text", { launcher: "0", target: 1, missile: "standard" }],
    ["a property name", { launcher: 0, target: "length", missile: "standard" }],
    ["an array", { launcher: [0], target: 1, missile: "standard" }],
    ["a negative ordinal", { launcher: -1, target: 1, missile: "standard" }],
    ["a fraction", { launcher: 0, target: 1.5, missile: "standard" }],
    ["no number", { launcher: Number.NaN, target: 1, missile: "standard" }],
    ["a ninth ship", { launcher: 0, target: 8, missile: "standard" }],
    [
      "the player at itself",
      { launcher: "player", target: "player", missile: "standard" },
    ],
  ])(
    "should refuse %s with one warning and an unchanged world",
    (_name, request) => {
      const { scene } = eightShips();
      const before = hashWorld(scene.player, scene.world);

      expect(launchMissileForTest(scene.world, scene.player, request)).toBe(
        false,
      );

      expect(scene.world.missileLaunches).toEqual([]);
      expect(hashWorld(scene.player, scene.world)).toBe(before);
      expect(warn.mock.calls).toEqual([[MISSILE_LAUNCH_SEAM_INVALID]]);
    },
  );
});
