// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The cabin overheating warning rule (DEATH-07, Phase 30, D-01, plan 30-06):
 * "Cabin overheating" once per approach, at half of the CT gauge (128 of 256
 * degrees), only while the sun or the air is heating the cabin, and ready again
 * only after the cabin fell below 120 degrees.
 *
 * The levels are the requirement's numbers (30-CONTEXT D-01 and the PROJECT.md
 * row), written out here and not read back from the code under test.
 */

import { describe, expect, it } from "vitest";

import {
  HEAT_WARNING_REARM_TEMPERATURE,
  HEAT_WARNING_TEMPERATURE,
  createHeatWarningState,
  stepHeatWarning,
} from "../../src/app/heat-warning.js";

/** How many lines a run of `[temperature, heating]` readings shows. */
function lines(
  readings: readonly (readonly [number, boolean])[],
  state = createHeatWarningState(),
): number {
  let shown = 0;
  for (const [temperature, heating] of readings) {
    if (stepHeatWarning(state, temperature, heating)) shown += 1;
  }
  return shown;
}

describe("the levels", () => {
  it("is half of the CT gauge to warn and 120 degrees to be ready again", () => {
    expect(HEAT_WARNING_TEMPERATURE).toBe(128);
    expect(HEAT_WARNING_REARM_TEMPERATURE).toBe(120);
  });

  it("shows nothing at 127.99 degrees and a line at 128 and at 128.01", () => {
    expect(lines([[127.99, true]])).toBe(0);
    expect(lines([[128, true]])).toBe(1);
    expect(lines([[128.01, true]])).toBe(1);
  });

  it("is ready at the start of a session", () => {
    expect(createHeatWarningState().armed).toBe(true);
  });
});

describe("once per approach", () => {
  it("shows one line for a cabin that heats from 100 to 250 degrees", () => {
    const run: [number, boolean][] = [];
    for (let degrees = 100; degrees <= 250; degrees += 0.5) {
      run.push([degrees, true]);
    }

    expect(lines(run)).toBe(1);
  });

  it("shows no second line for a ship that swings between 121 and 140 degrees", () => {
    const run: [number, boolean][] = [];
    for (let swing = 0; swing < 20; swing += 1) {
      run.push(
        [121, true],
        [128, true],
        [140, true],
        [140, false],
        [121, false],
      );
    }

    expect(lines(run)).toBe(1);
  });

  it("is not ready again at exactly 120 degrees, and is ready below it", () => {
    expect(
      lines([
        [130, true],
        [120, false],
        [130, true],
      ]),
    ).toBe(1);
    expect(
      lines([
        [130, true],
        [119.99, false],
        [130, true],
      ]),
    ).toBe(2);
  });

  it("shows a new line after each cooling below 120 degrees", () => {
    const approach: [number, boolean][] = [
      [60, false],
      [100, true],
      [128, true],
      [200, true],
      [119, false],
    ];

    expect(lines([...approach, ...approach, ...approach])).toBe(3);
  });

  it("keeps the line spent while the cabin is not heating, and shows no second one when heat returns", () => {
    const state = createHeatWarningState();

    expect(stepHeatWarning(state, 130, true)).toBe(true);
    expect(stepHeatWarning(state, 129, false)).toBe(false);
    expect(stepHeatWarning(state, 131, true)).toBe(false);
  });
});

describe("heat that is not the sun's or the air's", () => {
  it("shows no line for a cabin that lasers brought to 200 degrees and that is not heating", () => {
    expect(
      lines([
        [60, false],
        [150, false],
        [200, false],
        [199.9, false],
      ]),
    ).toBe(0);
  });

  it("still warns later, once, when the sun then heats that cabin", () => {
    const state = createHeatWarningState();

    expect(stepHeatWarning(state, 200, false)).toBe(false);
    expect(stepHeatWarning(state, 200.1, true)).toBe(true);
    expect(stepHeatWarning(state, 200.2, true)).toBe(false);
  });
});

describe("a temperature that is not a number", () => {
  it.each([Number.NaN, Infinity, -Infinity])(
    "does nothing for %s: no line, and neither spent nor restored",
    (bad) => {
      const ready = createHeatWarningState();
      expect(stepHeatWarning(ready, bad, true)).toBe(false);
      expect(stepHeatWarning(ready, 130, true)).toBe(true);

      const spent = createHeatWarningState();
      stepHeatWarning(spent, 130, true);
      expect(stepHeatWarning(spent, bad, true)).toBe(false);
      expect(stepHeatWarning(spent, 130, true)).toBe(false);
    },
  );
});
