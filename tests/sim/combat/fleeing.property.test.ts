// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The player's fleeing status machine (AI-04, plan 23.1-06) against Oolite's
 * `PlayerEntity.m:3081-3097` at pin 7437f22. Every expected status is read off
 * the C's else-if chain, never off a run of the port.
 */

import { describe, expect, it } from "vitest";

import {
  PLAYER_FLEEING_MAYBE,
  PLAYER_FLEEING_NONE,
  stepFleeing,
} from "../../../src/sim/combat/fleeing.js";
import type { FleeingInputs } from "../../../src/sim/combat/fleeing.js";

describe("stepFleeing", () => {
  it("should turn NONE into MAYBE at red when the player stopped firing 10 s ago and flies above 75 % of top speed", () => {
    // Arrange: PlayerEntity.m:3092-3093.
    const inputs: FleeingInputs = {
      ...STEADY,
      alert: RED,
      ticksSinceShot: 1201,
      speed: 300,
    };

    // Act
    const next = stepFleeing(PLAYER_FLEEING_NONE, inputs);

    // Assert
    expect(next).toBe(PLAYER_FLEEING_MAYBE);
  });
});

// Helpers

/** Oolite's `ALERT_CONDITION_RED` (`ShipEntity.h:172`). */
const RED = 3;

/** The Cobra's top speed (`max_flight_speed` 350); 0.75 of it is 262.5. */
const TOP_SPEED = 350;

/** Full banks and shields, idle, never fired, at green. */
const STEADY: FleeingInputs = {
  alert: 1,
  ticksSinceShot: 12_000,
  speed: 0,
  maxSpeed: TOP_SPEED,
  energy: 256,
  fwdShield: 128,
  aftShield: 128,
  cargoDumpedSinceShot: false,
};
