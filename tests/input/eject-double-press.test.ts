// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The eject key's double press (Phase 31, D-10, DEATH-09): Oolite's escape pod
 * key arms on a first press and launches on a second press made before the
 * first press's time plus `KEY_REPEAT_INTERVAL`, 0.20 s of wall-clock time;
 * any second press disarms (`PlayerEntityControls.m:1434-1463`). The input
 * state is driven with an injected clock in milliseconds.
 */

import { describe, expect, it } from "vitest";

import { createBindingMap } from "../../src/input/bindings.js";
import { createInputState } from "../../src/input/keyboard.js";
import type { InputState } from "../../src/input/keyboard.js";

const EJECT = { kind: "ejectEscapePod" } as const;

describe("createInputState and the eject double press (D-10)", () => {
  it("should send one eject command for two Escape presses 100 ms apart in flight", () => {
    // Arrange
    const { state, clock } = flightInput();

    // Act
    press(state, "Escape");
    clock.advance(100);
    press(state, "Escape");

    // Assert
    expect(state.drainCommands()).toEqual([EJECT]);
  });
});

// Helpers

interface ManualClock {
  readonly now: () => number;
  advance(ms: number): void;
}

function manualClock(): ManualClock {
  let ms = 1_000;
  return {
    now: () => ms,
    advance: (step) => {
      ms += step;
    },
  };
}

/** A fresh input state in the flight context on a manual clock. */
function flightInput(ejectAllowed: () => boolean = () => true): {
  state: InputState;
  clock: ManualClock;
} {
  const clock = manualClock();
  const state = createInputState(createBindingMap(), {
    now: clock.now,
    ejectAllowed,
  });
  return { state, clock };
}

/** A whole key press: down, then up. */
function press(state: InputState, code: string): void {
  state.keyDown(code, false);
  state.keyUp(code);
}
