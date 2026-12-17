// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * `canScoop` (CBT-11, Phase 24 D-01, plan 24-07): Oolite's `canScoop:`
 * (`ShipEntity.m:11183-11209`), its refusals in order and the two planes a pod
 * must be on the right side of.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { canScoop, towedToPlayer } from "../../../src/sim/combat/scoop.js";
import type { ScoopHauler } from "../../../src/sim/combat/scoop.js";
import {
  axisAngle,
  identity,
  mul,
  rotate,
  vec,
} from "../../../src/sim/math.js";
import type { Quat, Vec3 } from "../../../src/sim/math.js";
import { PLAYER_ID } from "../../../src/sim/world/ids.js";
import { createWorld } from "../../../src/sim/world/world.js";
import { FAR, spawnPiece } from "../../helpers/scoop-scenario.js";

const PLAYER: ScoopHauler = {
  position: FAR,
  orientation: identity(),
  scanClass: "CLASS_PLAYER",
};

const ROOM = { working: true, capacityPods: 20, held: 0 };

/** Inside the scoop's quarter: ahead of the ship and below it. */
const AHEAD_AND_BELOW = vec(0, -10, -40);

describe("canScoop", () => {
  it("should accept a pod ahead of and below a ship with a working scoop and room", () => {
    const pod = spawnPiece(createWorld(1), AHEAD_AND_BELOW);

    expect(canScoop(PLAYER, pod, ROOM)).toBe(true);
  });

  it("should refuse when the scoop is missing or damaged", () => {
    const pod = spawnPiece(createWorld(1), AHEAD_AND_BELOW);

    expect(canScoop(PLAYER, pod, { ...ROOM, working: false })).toBe(false);
  });

  it.each([
    { held: 19, accepted: true },
    { held: 20, accepted: false },
    { held: 21, accepted: false },
  ])(
    "should answer $accepted with $held pods in a hold of 20",
    ({ held, accepted }) => {
      const pod = spawnPiece(createWorld(1), AHEAD_AND_BELOW);

      expect(canScoop(PLAYER, pod, { ...ROOM, held })).toBe(accepted);
    },
  );

  it("should refuse a scooper that is itself cargo: it has no power", () => {
    const pod = spawnPiece(createWorld(1), AHEAD_AND_BELOW);

    expect(canScoop({ ...PLAYER, scanClass: "CLASS_CARGO" }, pod, ROOM)).toBe(
      false,
    );
  });

  it("should refuse a body that is not cargo", () => {
    const body = spawnPiece(createWorld(1), AHEAD_AND_BELOW);
    body.scanClass = "CLASS_NEUTRAL";

    expect(canScoop(PLAYER, body, ROOM)).toBe(false);
  });

  it("should refuse a pod that holds nothing", () => {
    const pod = spawnPiece(createWorld(1), AHEAD_AND_BELOW, {
      commodity: "",
      amount: 0,
    });

    expect(canScoop(PLAYER, pod, ROOM)).toBe(false);
  });

  it("should accept a pod exactly abeam and exactly level", () => {
    const pod = spawnPiece(createWorld(1), vec(30, 0, 0));

    expect(canScoop(PLAYER, pod, ROOM)).toBe(true);
  });

  it("should take a pod for the player only from ahead and below, however the ship is turned", () => {
    fc.assert(
      fc.property(attitude(), offThePlanes(), (orientation, local) => {
        const pod = podAt(orientation, local);

        expect(canScoop({ ...PLAYER, orientation }, pod, ROOM)).toBe(
          local.z < 0 && local.y < 0,
        );
      }),
    );
  });

  it("should take a pod for another ship from anywhere ahead", () => {
    fc.assert(
      fc.property(attitude(), offThePlanes(), (orientation, local) => {
        const pod = podAt(orientation, local);

        expect(
          canScoop(
            { ...PLAYER, orientation, scanClass: "CLASS_NEUTRAL" },
            pod,
            ROOM,
          ),
        ).toBe(local.z < 0);
      }),
    );
  });
});

// Helpers

/** A pod at `local` in the axes of a ship at `FAR` turned by `orientation`. */
function podAt(orientation: Quat, local: Vec3) {
  return spawnPiece(createWorld(1), rotate(orientation, local));
}

/** Any pitch followed by any yaw. */
function attitude() {
  const angle = fc.double({ min: -3, max: 3, noNaN: true });
  return fc
    .tuple(angle, angle)
    .map(([pitch, yaw]) =>
      mul(axisAngle(1, 0, 0, pitch), axisAngle(0, 1, 0, yaw)),
    );
}

/**
 * A place near the ship, at least a millimetre off the two planes: at `FAR` a
 * position is exact to nanometres, so a turn cannot move it across one.
 */
function offThePlanes() {
  const side = fc
    .tuple(
      fc.constantFrom(-1, 1),
      fc.double({ min: 1e-3, max: 80, noNaN: true }),
    )
    .map(([sign, size]) => sign * size);
  return fc.record({
    x: fc.double({ min: -80, max: 80, noNaN: true }),
    y: side,
    z: side,
  });
}

describe("towedToPlayer (Phase 30, D-03)", () => {
  it("should be false without a world and for a world with nothing towed", () => {
    const world = createWorld(1);
    spawnPiece(world, AHEAD_AND_BELOW);

    expect(towedToPlayer(undefined)).toBe(false);
    expect(towedToPlayer(world)).toBe(false);
  });

  it("should be true while a live pod is towed with the player as its hauler", () => {
    const world = createWorld(1);
    const pod = spawnPiece(world, AHEAD_AND_BELOW);
    pod.nav.behaviour = "TRACTORED";
    pod.nav.targetId = PLAYER_ID;

    expect(towedToPlayer(world)).toBe(true);
  });

  it("should be false for a pod towed by another ship, and once the tow has ended", () => {
    const world = createWorld(1);
    const pod = spawnPiece(world, AHEAD_AND_BELOW);
    pod.nav.behaviour = "TRACTORED";
    pod.nav.targetId = PLAYER_ID + 1;
    expect(towedToPlayer(world)).toBe(false);

    pod.nav.targetId = PLAYER_ID;
    expect(towedToPlayer(world)).toBe(true);
    pod.nav.behaviour = "IDLE";
    expect(towedToPlayer(world)).toBe(false);
  });

  it("should be false for a pod that is already dead", () => {
    const world = createWorld(1);
    const pod = spawnPiece(world, AHEAD_AND_BELOW);
    pod.nav.behaviour = "TRACTORED";
    pod.nav.targetId = PLAYER_ID;
    pod.dead = true;

    expect(towedToPlayer(world)).toBe(false);
  });
});
