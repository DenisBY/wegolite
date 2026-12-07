// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The tractor and the capture of a scooped pod (CBT-11, Phase 24 D-01, plan
 * 24-07): Oolite's `behaviour_tractored:` and `scoopUpProcess:`
 * (`ShipEntity.m:3729-3803, 11249-11378`). The expected numbers are worked out
 * by hand from the C, never read back from the code.
 */

import { describe, expect, it } from "vitest";

import { tractorStep } from "../../../src/sim/combat/scoop.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import { add, vec } from "../../../src/sim/math.js";
import { PLAYER_ID } from "../../../src/sim/world/ids.js";
import { createWorld } from "../../../src/sim/world/world.js";
import {
  FAR,
  playerInFlight,
  scooped,
  scoopOptions,
  spawnPiece,
  stepScene,
} from "../../helpers/scoop-scenario.js";

/** Ahead of the nose and a little low: the hull of a slow ship reaches it. */
const AHEAD_AND_BELOW = vec(0, -10, -60);

describe("tractorStep", () => {
  it("should change the velocity by the three terms of behaviour_tractored and nothing else", () => {
    // Mass 1000 kg: tf = 2500 / 1000 = 2.5. With dt = 0.5 s the factors are
    // 0.5 x 0.25 x 2.5 = 0.3125 (velocity), 0.5 x 0.5 x 2.5 = 0.625 (spring)
    // and 0.5 x 5 x 2.5 / 100^2 = 0.000625 (inverse square).
    const pod = spawnPiece(createWorld(1), vec(0, 0, 0), {
      velocity: vec(0, 8, 0),
    });
    const hauler = {
      point: add(FAR, vec(0, -60, -80)),
      velocity: vec(4, 0, -100),
    };

    const outcome = tractorStep(pod, hauler, 1000, 0.5);

    expect(outcome).toBe("pulled");
    // x: 0.3125 x 4; y: 8 - 2.5 - 37.5 - 0.0375; z: -31.25 - 50 - 0.05.
    expect(pod.velocity.x).toBeCloseTo(1.25, 5);
    expect(pod.velocity.y).toBeCloseTo(-32.0375, 5);
    expect(pod.velocity.z).toBeCloseTo(-81.3, 5);
  });
});

describe("a pod ahead of and below a slow player", () => {
  it("should be towed in and land at index 0 of the hold, announced with its contents", () => {
    const player = playerInFlight(10);
    const world = createWorld(7);
    const combat = createPlayerCombatState();
    combat.hold = [{ commodity: "textiles", amount: 1 }];
    const pod = spawnPiece(world, AHEAD_AND_BELOW, {
      commodity: "gold",
      amount: 7,
    });

    const seen: ReturnType<typeof scooped> = [];
    let towed = 0;
    for (let tick = 0; tick < 600 && seen.length === 0; tick += 1) {
      seen.push(...scooped(stepScene(player, world, combat, scoopOptions())));
      if (pod.nav.behaviour === "TRACTORED") towed += 1;
    }

    expect(towed).toBeGreaterThan(1);
    expect(seen).toEqual([
      {
        kind: "cargoScooped",
        scooper: PLAYER_ID,
        commodity: "gold",
        amount: 7,
        holdFull: false,
      },
    ]);
    expect(combat.hold).toEqual([
      { commodity: "gold", amount: 7 },
      { commodity: "textiles", amount: 1 },
    ]);
    expect(world.store.get(pod.id)).toBeUndefined();
  });
});
