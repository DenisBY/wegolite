// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The replay harness's backlog rule (D-08, DET-F1): `runToSteps` drops the
 * accumulator only after a real stall, the same rule as the live loop in
 * `src/app/game-loop.ts`, and keeps throwing on a damaged (non-finite) frame.
 */

import { describe, expect, it } from "vitest";

import { runToSteps } from "../../src/sim/loop.js";
import { initState } from "../../src/sim/state.js";
import type { InputFrame } from "../../src/sim/state.js";
import { DT } from "../../src/sim/step.js";

const IDLE: InputFrame = {
  pitch: 0,
  roll: 0,
  speed: 0,
  precision: false,
  thrust: 0,
};
const idleAtTick = (): InputFrame => IDLE;

describe("runToSteps", () => {
  it.each([
    // 10 s of frames owe exactly 1200 steps; a frame that runs five steps
    // keeps its remainder, so no extra frame is needed.
    { fps: 29, frames: 290 },
    { fps: 25, frames: 250 },
  ])(
    "should reach 1200 steps after exactly $frames frames at $fps fps",
    ({ fps, frames }) => {
      // Arrange
      const list = steadyFrames(1 / fps, 300);

      // Act
      const result = runToSteps(initState(), list, idleAtTick, 1200);

      // Assert
      expect(result.steps).toBe(1200);
      expect(result.frames).toBe(frames);
    },
  );

  it("should still throw when the frames end before the target", () => {
    // Arrange: 290 frames of 1/29 s hold 1200 steps, not 1201.
    const list = steadyFrames(1 / 29, 290);

    // Act and Assert
    expect(() => runToSteps(initState(), list, idleAtTick, 1201)).toThrow(
      "frame list exhausted",
    );
  });

  it("should drop the backlog of a real stall", () => {
    // Arrange: 0.25 s owes 30 steps, runs five and drops the other 25; each
    // DT frame after it then runs exactly one step.
    const list = [0.25, DT, DT];

    // Act
    const result = runToSteps(initState(), list, idleAtTick, 7);

    // Assert: kept, the backlog would have finished in the second frame.
    expect(result.frames).toBe(3);
    expect(result.accumulator).toBeCloseTo(0, 9);
  });

  it("should throw on a NaN frame delta", () => {
    // Arrange
    const list = [DT, Number.NaN, DT];

    // Act and Assert
    expect(() => runToSteps(initState(), list, idleAtTick, 3)).toThrow(
      RangeError,
    );
  });
});

// Helpers

function steadyFrames(delta: number, count: number): number[] {
  return Array.from({ length: count }, () => delta);
}
