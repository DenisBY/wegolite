// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The one docked entry (D-12, DEATH-09): `enterDocked` is what the manual
 * capture, the docking computer and the escape pod's rescue all go through. The
 * contract is tested here with the rescue's `via` as well, because plan 31-03
 * is its first caller.
 */

import { describe, expect, it } from "vitest";

import { enterDocked } from "../../src/sim/dock/enter.js";
import {
  dockMouthPosition,
  initFlightState,
} from "../../src/sim/flight/state.js";
import type { FlightState } from "../../src/sim/flight/state.js";
import { vec } from "../../src/sim/math.js";
import { NO_ENTITY } from "../../src/sim/world/ids.js";
import { laveFixture } from "../helpers/lave.js";

const { layout } = laveFixture();

/** An in-flight state with every field the docking resets set to something else. */
function busyInFlight(): FlightState {
  const state = initFlightState(layout);
  state.mode = "inFlight";
  state.speed = 321;
  state.pitchRate = 0.4;
  state.rollRate = -0.7;
  state.impulse = vec(1, 2, 3);
  state.drift = vec(-4, 5, -6);
  state.position = vec(10, 20, 30);
  state.torus = { engaged: true, factor: 32, massLocked: true, lastFactor: 32 };
  state.dockArmed = true;
  state.dockCount = 4;
  state.clockSeconds = 1_000;
  state.hyperspaceCountdown = 7;
  state.hyperspaceTarget = { id: "diso", dist: 9, fuelCost: 36 };
  state.doppelgangerId = 117;
  return state;
}

describe("enterDocked (D-12)", () => {
  it("docks the ship at the dock mouth, at rest, and reports the rescue docking", () => {
    // Arrange
    const state = busyInFlight();

    // Act
    const events = enterDocked(state, layout, "escapePod", 43_200);

    // Assert
    expect(events).toEqual([
      { kind: "docked", via: "escapePod", clockDelta: 43_200 },
    ]);
    expect(state.mode).toBe("docked");
    expect(state.speed).toBe(0);
    expect(state.pitchRate).toBe(0);
    expect(state.rollRate).toBe(0);
    expect(state.impulse).toEqual(vec(0, 0, 0));
    expect(state.drift).toEqual(vec(0, 0, 0));
    expect(state.position).toEqual(dockMouthPosition(layout));
    expect(state.orientation).toEqual(layout.stationBaseQuat);
    expect(state.torus).toEqual({
      engaged: false,
      factor: 1,
      massLocked: false,
      lastFactor: 1,
    });
    expect(state.dockArmed).toBe(false);
    expect(state.clockSeconds).toBe(1_000 + 43_200);
    expect(state.dockCount).toBe(5);
    expect(state.hyperspaceCountdown).toBe(0);
    expect(state.hyperspaceTarget).toBeNull();
    expect(state.doppelgangerId).toBe(NO_ENTITY);
  });

  it("leaves the clock where it was for a manual docking (clockDelta 0)", () => {
    // Arrange
    const state = busyInFlight();

    // Act
    const events = enterDocked(state, layout, "manual", 0);

    // Assert
    expect(events).toEqual([{ kind: "docked", via: "manual", clockDelta: 0 }]);
    expect(state.clockSeconds).toBe(1_000);
    expect(state.mode).toBe("docked");
  });
});
