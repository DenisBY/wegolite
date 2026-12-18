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

  it("should send nothing for a single Escape press", () => {
    // Arrange
    const { state, clock } = flightInput();

    // Act
    press(state, "Escape");
    clock.advance(1_000);

    // Assert
    expect(state.drainCommands()).toEqual([]);
  });

  it("should eject for presses 199 ms apart", () => {
    // Arrange
    const { state, clock } = flightInput();

    // Act
    press(state, "Escape");
    clock.advance(199);
    press(state, "Escape");

    // Assert
    expect(state.drainCommands()).toEqual([EJECT]);
  });

  it("should not eject for presses exactly 200 ms apart, Oolite's strict less-than", () => {
    // Arrange
    const { state, clock } = flightInput();

    // Act
    press(state, "Escape");
    clock.advance(200);
    press(state, "Escape");

    // Assert
    expect(state.drainCommands()).toEqual([]);
  });

  it("should let a late second press only disarm, so a third press arms and a fourth ejects", () => {
    // Arrange
    const { state, clock } = flightInput();
    press(state, "Escape");
    clock.advance(200);
    press(state, "Escape");

    // Act
    clock.advance(10);
    press(state, "Escape");
    const afterThird = state.drainCommands();
    clock.advance(150);
    press(state, "Escape");

    // Assert
    expect(afterThird).toEqual([]);
    expect(state.drainCommands()).toEqual([EJECT]);
  });

  it("should count a held key's repeats as nothing, and eject on a fresh press after the release", () => {
    // Arrange
    const { state, clock } = flightInput();
    state.keyDown("Escape", false);

    // Act
    clock.advance(30);
    state.keyDown("Escape", true);
    clock.advance(30);
    state.keyDown("Escape", true);
    const whileHeld = state.drainCommands();
    state.keyUp("Escape");
    clock.advance(30);
    press(state, "Escape");

    // Assert
    expect(whileHeld).toEqual([]);
    expect(state.drainCommands()).toEqual([EJECT]);
  });

  it("should disarm on a pause, count no press while paused, and only arm on the first press after it", () => {
    // Arrange
    const { state, clock } = flightInput();
    press(state, "Escape");

    // Act
    state.setPaused(true);
    clock.advance(20);
    press(state, "Escape");
    state.setPaused(false);
    clock.advance(20);
    press(state, "Escape");

    // Assert
    expect(state.drainCommands()).toEqual([]);
  });

  it("should count the press after a resume as a first press that a quick second one completes", () => {
    // Arrange
    const { state, clock } = flightInput();
    state.setPaused(true);
    state.setPaused(false);

    // Act
    press(state, "Escape");
    clock.advance(50);
    press(state, "Escape");

    // Assert
    expect(state.drainCommands()).toEqual([EJECT]);
  });

  it.each([
    "chart",
    "flightStatus",
    "saveScreen",
    "dockHome",
    "dockScreen",
    "gameOver",
  ] as const)(
    "should never arm on the %s context, so one press back in flight only arms",
    (context) => {
      // Arrange
      const { state, clock } = flightInput();
      state.setContext(context);

      // Act
      press(state, "Escape");
      clock.advance(20);
      press(state, "Escape");
      state.setContext("flight");
      clock.advance(20);
      press(state, "Escape");

      // Assert
      expect(state.drainCommands()).toEqual([]);
    },
  );

  it("should not count an Escape that closes the chart as the first press (DEATH-09)", () => {
    // Arrange
    const { state, clock } = flightInput();
    state.setContext("chart");

    // Act
    press(state, "Escape");
    const back = state.drainChartActions();
    state.setContext("flight");
    clock.advance(50);
    press(state, "Escape");

    // Assert
    expect(back).toEqual(["chartBack"]);
    expect(state.drainCommands()).toEqual([]);
  });

  it("should disarm on clearAll, the blur, hidden tab, fullscreen and pointer-lock reset", () => {
    // Arrange
    const { state, clock } = flightInput();
    press(state, "Escape");

    // Act
    state.clearAll();
    clock.advance(50);
    press(state, "Escape");

    // Assert
    expect(state.drainCommands()).toEqual([]);
  });

  it("should disarm on a context change and its return", () => {
    // Arrange
    const { state, clock } = flightInput();
    press(state, "Escape");

    // Act
    state.setContext("chart");
    state.setContext("flight");
    clock.advance(50);
    press(state, "Escape");

    // Assert
    expect(state.drainCommands()).toEqual([]);
  });

  it("should stay armed when the context is set to the one it already is", () => {
    // Arrange
    const { state, clock } = flightInput();
    press(state, "Escape");

    // Act
    state.setContext("flight");
    clock.advance(50);
    press(state, "Escape");

    // Assert
    expect(state.drainCommands()).toEqual([EJECT]);
  });

  it("should neither arm nor send while the eject is not allowed (the launch)", () => {
    // Arrange
    let allowed = false;
    const { state, clock } = flightInput(() => allowed);

    // Act
    press(state, "Escape");
    clock.advance(20);
    press(state, "Escape");
    const whileLaunching = state.drainCommands();
    allowed = true;
    clock.advance(20);
    press(state, "Escape");

    // Assert
    expect(whileLaunching).toEqual([]);
    expect(state.drainCommands()).toEqual([]);
  });

  it("should disarm an armed press when a press is not allowed", () => {
    // Arrange
    let allowed = true;
    const { state, clock } = flightInput(() => allowed);
    press(state, "Escape");

    // Act
    allowed = false;
    clock.advance(20);
    press(state, "Escape");
    allowed = true;
    clock.advance(20);
    press(state, "Escape");

    // Assert
    expect(state.drainCommands()).toEqual([]);
  });

  it("should send the command whatever the equipment, since the input state reads none (D-09)", () => {
    // Arrange: the input state is built from the bindings and the clock only,
    // so no profile, pod or damage can reach it.
    const { state, clock } = flightInput();

    // Act
    press(state, "Escape");
    clock.advance(100);
    press(state, "Escape");
    clock.advance(1_000);
    press(state, "Escape");
    clock.advance(100);
    press(state, "Escape");

    // Assert
    expect(state.drainCommands()).toEqual([EJECT, EJECT]);
  });
});

describe("the escapeSequence input context (D-03)", () => {
  it("should resolve only the pause key", () => {
    // Arrange
    const { state, clock } = flightInput();
    const opened: string[] = [];
    state.setStationScreenHandler((action) => opened.push(action));
    state.setContext("escapeSequence");

    // Act
    for (const code of [
      "Escape",
      "F5",
      "F6",
      "KeyW",
      "KeyA",
      "KeyR",
      "KeyH",
      "Digit1",
      "Digit2",
    ]) {
      press(state, code);
      clock.advance(50);
    }
    state.keyDown("ArrowUp", false);
    const frame = state.frame();
    press(state, "KeyP");

    // Assert
    expect(state.drainCommands()).toEqual([]);
    expect(state.drainChartActions()).toEqual([]);
    expect(state.drainFlightStatusActions()).toEqual([]);
    expect(state.drainStationActions()).toEqual([]);
    expect(opened).toEqual([]);
    expect(frame).toEqual({ pitch: 0, roll: 0, speed: 0, precision: false });
    expect(state.consumePauseToggle()).toBe(true);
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
