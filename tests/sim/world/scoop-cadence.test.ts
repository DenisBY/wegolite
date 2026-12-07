// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Cross-cadence determinism of a scoop (CBT-11, D-01; the QUAL-11 standing gate;
 * plan 24-07): a pod drifts into a slowly closing player, is taken in tow and
 * captured. Replayed with frame deltas of 1/30, 1/60 and 1/144 s through the
 * fixed-step accumulator of `debris-cadence.test.ts`, every tick's `hashWorld`
 * must be identical.
 */

import { describe, expect, it } from "vitest";

import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import type { HoldPod } from "../../../src/sim/economy/cargo.js";
import { clampFrameDelta } from "../../../src/sim/loop.js";
import { vec } from "../../../src/sim/math.js";
import { DT, MAX_STEPS_PER_FRAME } from "../../../src/sim/time.js";
import { hashWorld } from "../../../src/sim/world/serialize.js";
import { createWorld } from "../../../src/sim/world/world.js";
import {
  playerInFlight,
  scoopOptions,
  spawnPiece,
  stepScene,
} from "../../helpers/scoop-scenario.js";

const TICKS = 480;

describe("a scoop across frame rates", () => {
  const reference = replay(60);

  it("should tow the pod for many ticks and end with it in the hold", () => {
    expect(reference.towedTicks).toBeGreaterThan(20);
    expect(reference.hold).toEqual([{ commodity: "furs", amount: 1 }]);
  });

  it.each([30, 144])(
    "should hash every tick at %i Hz as at 60 Hz and end with the same hold",
    (hz) => {
      const run = replay(hz);

      expect(run.hashes).toEqual(reference.hashes);
      expect(run.hold).toEqual(reference.hold);
    },
  );
});

// Helpers

interface Replay {
  /** The world hash after each tick, in tick order. */
  readonly hashes: readonly string[];
  readonly towedTicks: number;
  readonly hold: readonly HoldPod[];
}

/** The scene of `TICKS` ticks, stepped by frames of 1/`hz` seconds. */
function replay(hz: number): Replay {
  const player = playerInFlight(10);
  const world = createWorld(24);
  const combat = createPlayerCombatState();
  const options = scoopOptions();
  const pod = spawnPiece(world, vec(3, -12, -70), {
    commodity: "furs",
    velocity: vec(-0.5, 0.5, 4),
  });
  const hashes: string[] = [];
  let towedTicks = 0;
  let accumulator = 0;
  while (hashes.length < TICKS) {
    accumulator += clampFrameDelta(1 / hz);
    for (
      let steps = 0;
      accumulator >= DT && steps < MAX_STEPS_PER_FRAME && hashes.length < TICKS;
      steps += 1
    ) {
      stepScene(player, world, combat, options);
      accumulator -= DT;
      hashes.push(hashWorld(player, world, combat));
      if (!pod.dead && pod.nav.behaviour === "TRACTORED") towedTicks += 1;
    }
  }
  return { hashes, towedTicks, hold: combat.hold };
}
