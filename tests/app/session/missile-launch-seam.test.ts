// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The browser tests' missile launch (Phase 35, AI-06, CBT-22, plan 35-08): what
 * a page may ask for, and that a request flies through the real drain; and the
 * staged bursts and the counts beside it (plan 35-22, D-07, D-08). The hook
 * around them is tested in `probe-publisher.test.ts`.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  MISSILE_LAUNCH_SEAM_INVALID,
  countMissilesForTest,
  launchMissileForTest,
  stageBurstsForTest,
} from "../../../src/app/session/missile-launch-seam.js";
import type { ExplosionLayer } from "../../../src/render/bodies/explosions.js";
import { add, quat, vec } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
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

/** The scene's explosion layer, as far as staging reaches it, recorded. */
function recordingScene() {
  return {
    explosions: {
      addMissileBurst: vi.fn<ExplosionLayer["addMissileBurst"]>(),
      loadMissileBurst: vi.fn<ExplosionLayer["loadMissileBurst"]>(),
    },
  };
}

/** The vector without negative zeros, which mean the same place. */
const plain = ({ x, y, z }: Vec3): Vec3 => vec(x + 0, y + 0, z + 0);

/** The player turned so that its nose is -X, its right +Y and its up +Z. */
function turnedPlayer() {
  return {
    ...missileWorld().player,
    position: vec(1_000, 2_000, 3_000),
    orientation: quat(0.5, 0.5, 0.5, 0.5),
    flightTime: 12.5,
  };
}

describe("stageBurstsForTest (plan 35-22, D-08)", () => {
  it.each(["detonation", "breakup"] as const)(
    "should add each %s at its place in the ship's axes, in the order of the list",
    (look) => {
      const scene = recordingScene();

      expect(
        stageBurstsForTest(scene, turnedPlayer(), look, [
          [0, 0, 150],
          [10, 0, 0],
          [0, 10, 0],
          [-4, 5, 600],
        ]),
      ).toBe(true);

      const nose = vec(-1, 0, 0);
      expect(
        scene.explosions.addMissileBurst.mock.calls.map(
          ([position, forward, ...rest]) => [
            plain(position),
            plain(forward),
            ...rest,
          ],
        ),
      ).toEqual([
        [vec(850, 2_000, 3_000), nose, look, 12.5],
        [vec(1_000, 2_010, 3_000), nose, look, 12.5],
        [vec(1_000, 2_000, 3_010), nose, look, 12.5],
        [vec(400, 1_996, 3_005), nose, look, 12.5],
      ]);
      expect(warn).not.toHaveBeenCalled();
    },
  );

  it("should only ask for the textures for an empty list", () => {
    const scene = recordingScene();

    expect(stageBurstsForTest(scene, turnedPlayer(), "breakup", [])).toBe(true);

    expect(scene.explosions.loadMissileBurst).toHaveBeenCalledTimes(1);
    expect(scene.explosions.addMissileBurst).not.toHaveBeenCalled();
  });

  it("should take eight places at the edge of the range", () => {
    const scene = recordingScene();
    const places = Array.from({ length: 8 }, () => [-10_000, 0, 10_000]);

    expect(
      stageBurstsForTest(scene, turnedPlayer(), "detonation", places),
    ).toBe(true);

    expect(scene.explosions.addMissileBurst).toHaveBeenCalledTimes(8);
  });

  const GOOD = [0, 0, 150];
  it.each<[string, unknown, unknown]>([
    ["no look", undefined, [GOOD]],
    ["an unknown look", "collapse", [GOOD]],
    ["a property name as the look", "toString", [GOOD]],
    ["no list", "detonation", undefined],
    ["null", "detonation", null],
    ["a text", "detonation", "abc"],
    ["an object with a length", "detonation", { length: 0 }],
    ["one place without its list", "detonation", GOOD],
    ["nine places", "detonation", Array.from({ length: 9 }, () => GOOD)],
    ["a hole in the list", "detonation", [GOOD, undefined]],
    ["two numbers", "detonation", [GOOD, [0, 150]]],
    ["four numbers", "detonation", [GOOD, [0, 0, 150, 0]]],
    ["a digit as a text", "detonation", [GOOD, [0, 0, "150"]]],
    ["an object as a place", "detonation", [GOOD, { x: 0, y: 0, z: 150 }]],
    ["no number", "detonation", [GOOD, [0, Number.NaN, 150]]],
    ["an infinite number", "detonation", [GOOD, [0, 0, Infinity]]],
    ["a place too far ahead", "detonation", [GOOD, [0, 0, 10_001]]],
    ["a place too far to the left", "detonation", [GOOD, [-10_001, 0, 0]]],
  ])("should stage nothing for %s and warn once", (_name, look, offsets) => {
    const scene = recordingScene();

    expect(stageBurstsForTest(scene, turnedPlayer(), look, offsets)).toBe(
      false,
    );

    expect(scene.explosions.addMissileBurst).not.toHaveBeenCalled();
    expect(scene.explosions.loadMissileBurst).not.toHaveBeenCalled();
    expect(warn.mock.calls).toEqual([[MISSILE_LAUNCH_SEAM_INVALID]]);
  });
});

describe("countMissilesForTest (plan 35-22, D-07)", () => {
  /** A scene that drew these hulls by key and had these bursts live. */
  const sceneThatDrew = (
    hulls: ReadonlyMap<string, number>,
    bursts: { detonation: number; breakup: number },
  ) => ({
    npcs: { drawnCount: (key: string) => hulls.get(key) ?? 0 },
    explosions: { missileBurstCounts: () => bursts },
  });

  it("should count the live missiles, the drawn hulls of each type and the bursts of each look", () => {
    const { scene } = eightShips();
    for (const [target, missile] of [
      [1, "standard"],
      [2, "hardened"],
    ]) {
      launchMissileForTest(scene.world, scene.player, {
        launcher: 0,
        target,
        missile,
      });
    }
    stepMissiles(scene, 1);
    const before = hashWorld(scene.player, scene.world);

    const counts = countMissilesForTest(
      scene.world,
      sceneThatDrew(
        new Map([
          ["missile", 3],
          ["ecm-proof-missile", 4],
          ["viper", 8],
        ]),
        { detonation: 5, breakup: 6 },
      ),
    );

    expect(counts).toEqual({
      live: 2,
      standardHulls: 3,
      hardenedHulls: 4,
      detonations: 5,
      breakups: 6,
    });
    expect(hashWorld(scene.player, scene.world)).toBe(before);
  });

  it("should count zeros in a world of ships without a missile", () => {
    const { scene } = eightShips();

    expect(
      countMissilesForTest(
        scene.world,
        sceneThatDrew(new Map([["viper", 8]]), { detonation: 0, breakup: 0 }),
      ),
    ).toEqual({
      live: 0,
      standardHulls: 0,
      hardenedHulls: 0,
      detonations: 0,
      breakups: 0,
    });
  });
});
