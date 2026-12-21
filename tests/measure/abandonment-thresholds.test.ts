// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The verdict functions of the abandonment and capsule comparison (plan 33-01,
 * QUAL-16, D-07) judge fixed examples. The expected verdicts and interval ends
 * were worked out when the plan was written, apart from the code under test,
 * and the binomial interval is also checked against tails that are summed in
 * another way. In the unit project, so the full suite keeps checking the frozen
 * rules.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  binomialInterval,
  choiceVerdict,
  delayReading,
  explodedOnTime,
  flightTolerance,
  HIT_CASES,
  hitCaseVerdict,
  insideInterval,
  journeyVerdict,
  launchWithinSource,
  podFitAgrees,
  readRandomTest,
  STATED_INTERVALS,
} from "./abandonment-thresholds.js";
import type {
  Axes,
  ChoiceCounts,
  HitCase,
  LaunchReading,
} from "./abandonment-thresholds.js";
import type { Proportion } from "./oolite-comparison-thresholds.js";

/** Oolite's frame step in the container, about 6 frames a second. */
const STEP = 1 / 6;

describe("binomialInterval", () => {
  it.each([
    [160, 0.25, 26, 55],
    [480, 0.25, 96, 145],
    [1440, 0.25, 318, 403],
    [100, 0.25, 14, 37],
    [102, 0.5, 38, 64],
  ])("should give Binomial(%i, %d) the ends %i and %i", (n, p, low, high) => {
    // Act
    const interval = binomialInterval(n, p);

    // Assert
    expect(interval).toEqual([low, high]);
  });

  it("should give the ends that the rules state", () => {
    // Act
    const computed = STATED_INTERVALS.map(({ trials, chance }) =>
      binomialInterval(trials, chance),
    );

    // Assert
    expect(computed).toEqual(
      STATED_INTERVALS.map(({ low, high }) => [low, high]),
    );
  });

  it.each([
    [0, 0.25, 0, 0],
    [20, 0, 0, 0],
    [20, 1, 20, 20],
  ])(
    "should be total: Binomial(%i, %d) lies in %i to %i",
    (n, p, low, high) => {
      // Act
      const interval = binomialInterval(n, p);

      // Assert
      expect(interval).toEqual([low, high]);
    },
  );

  it("should always leave at most half a percent on each side, and be no wider than that needs", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 500 }),
        fc.double({
          min: 0,
          max: 1,
          minExcluded: true,
          maxExcluded: true,
          noNaN: true,
        }),
        (trials, p) => {
          // Act
          const [low, high] = binomialInterval(trials, p);

          // Assert
          const chances = bernoulliSum(trials, p);
          expect(low).toBeLessThanOrEqual(high);
          expect(total(chances.slice(0, low))).toBeLessThanOrEqual(
            0.005 + ROUNDING,
          );
          expect(total(chances.slice(high + 1))).toBeLessThanOrEqual(
            0.005 + ROUNDING,
          );
          expect(total(chances.slice(0, low + 1))).toBeGreaterThanOrEqual(
            0.005 - ROUNDING,
          );
          expect(total(chances.slice(high))).toBeGreaterThanOrEqual(
            0.005 - ROUNDING,
          );
        },
      ),
    );
  });
});

describe("insideInterval", () => {
  it.each([
    [95, false],
    [96, true],
    [145, true],
    [146, false],
  ])(
    "should judge %i launches of 480 at a quarter as %s",
    (successes, inside) => {
      // Act
      const verdict = insideInterval({ successes, trials: 480 }, 0.25);

      // Assert
      expect(verdict).toBe(inside);
    },
  );
});

describe("podFitAgrees", () => {
  it("should compare a drawn chance by the two shares", () => {
    // 285 of 300 is the mean at 0.95; 269 gives |z| = 2.46, 268 gives 2.58.
    expect(podFitAgrees(0.95, of(285, 300), of(269, 300))).toBe(true);
    expect(podFitAgrees(0.95, of(285, 300), of(268, 300))).toBe(false);
  });

  it("should hold a chance of 1 and of 0 to the exact count on both sides", () => {
    expect(podFitAgrees(1, of(300, 300), of(300, 300))).toBe(true);
    expect(podFitAgrees(1, of(299, 300), of(300, 300))).toBe(false);
    expect(podFitAgrees(1, of(300, 300), of(299, 300))).toBe(false);
    expect(podFitAgrees(1, of(299, 300), of(299, 300))).toBe(false);
    expect(podFitAgrees(0, of(0, 300), of(0, 300))).toBe(true);
    expect(podFitAgrees(0, of(1, 300), of(0, 300))).toBe(false);
    expect(podFitAgrees(0, of(1, 300), of(1, 300))).toBe(false);
  });

  it.each([0, 0.25, 1])(
    "should never agree on a side without ships at chance %d",
    (chance) => {
      expect(podFitAgrees(chance, of(0, 0), of(0, 0))).toBe(false);
    },
  );
});

describe("hitCaseVerdict", () => {
  it("should hold each side of a quarter case to its interval", () => {
    // Arrange
    const c1a = hitCase("c1a");

    // Assert: 317 against 318 is no difference between the sides.
    expect(hitCaseVerdict(c1a, of(318, 1440), of(318, 1440))).toBe("agrees");
    expect(hitCaseVerdict(c1a, of(317, 1440), of(318, 1440))).toBe("differs");
    expect(hitCaseVerdict(c1a, of(318, 1440), of(317, 1440))).toBe("differs");
  });

  it("should hold the two sides of a quarter case to each other", () => {
    // Arrange: all three counts lie inside the interval of 480 rolls.
    const c1b = hitCase("c1b");

    // Assert
    expect(hitCaseVerdict(c1b, of(120, 480), of(145, 480))).toBe("agrees");
    expect(hitCaseVerdict(c1b, of(96, 480), of(145, 480))).toBe("differs");
  });

  it.each(["c1c-eighth", "c1c-sixty-four", "c1c-no-pod"])(
    "should allow the control %s no launch on either side",
    (id) => {
      // Arrange
      const control = hitCase(id);

      // Assert
      expect(hitCaseVerdict(control, of(0, 300), of(0, 300))).toBe("agrees");
      expect(hitCaseVerdict(control, of(1, 300), of(0, 300))).toBe("differs");
      expect(hitCaseVerdict(control, of(0, 300), of(1, 300))).toBe("differs");
      expect(hitCaseVerdict(control, of(0, 0), of(0, 300))).toBe("differs");
    },
  );
});

describe("launchWithinSource", () => {
  it("should accept a launch that follows the source's formula", () => {
    expect(launchWithinSource(launchWith({}))).toBe(true);
  });

  it.each([0, 1, 2])(
    "should accept a capsule 1.0 m/s off on axis %i and refuse 1.01",
    (axis) => {
      for (const sign of [1, -1]) {
        const near = launchWith({ capsule: along(axis, sign * 1.0) });
        const far = launchWith({ capsule: along(axis, sign * 1.01) });
        expect(launchWithinSource(near)).toBe(true);
        expect(launchWithinSource(far)).toBe(false);
      }
    },
  );

  it.each([0, 1, 2])(
    "should scale the same bound by the mass ratio for the recoil on axis %i",
    (axis) => {
      for (const sign of [1, -1]) {
        const near = launchWith({ recoil: along(axis, sign * 1.0 * RATIO) });
        const far = launchWith({ recoil: along(axis, sign * 1.01 * RATIO) });
        expect(launchWithinSource(near)).toBe(true);
        expect(launchWithinSource(far)).toBe(false);
      }
    },
  );
});

describe("flightTolerance", () => {
  it("should allow two percent, three steps and the delay at 50 m/s", () => {
    // 6 m + 50 m/s x (0.5 s + 0.05 s), whichever side thinks first.
    expect(flightTolerance("distance", 300, STEP, 0.05)).toBeCloseTo(33.5, 9);
    expect(flightTolerance("distance", 300, STEP, -0.05)).toBeCloseTo(33.5, 9);
  });

  it("should cap the delay at 0.2 s and one and a half steps", () => {
    // 6 m + 50 m/s x (0.5 s + 0.45 s).
    for (const delay of [0.45, 0.9, -0.9]) {
      expect(flightTolerance("distance", 300, STEP, delay)).toBeCloseTo(
        53.5,
        9,
      );
    }
  });

  it("should always grow by 150 m per second of mean step below the cap", () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 0.25, noNaN: true }),
        fc.double({ min: 0, max: 0.25, noNaN: true }),
        // Below the cap at every step, since the cap is at least 0.2 s.
        fc.double({ min: -0.2, max: 0.2, noNaN: true }),
        (step, otherStep, delay) => {
          // Act
          const change =
            flightTolerance("distance", 300, otherStep, delay) -
            flightTolerance("distance", 300, step, delay);

          // Assert
          expect(change).toBeCloseTo(150 * (otherStep - step), 9);
        },
      ),
    );
  });

  it("should always allow the speed two percent and nothing for steps or delay", () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 0.25, noNaN: true }),
        fc.double({ noNaN: true, noDefaultInfinity: true }),
        (step, delay) => {
          expect(flightTolerance("speed", 50, step, delay)).toBe(1);
        },
      ),
    );
  });
});

describe("delayReading", () => {
  it.each([0.06, 0.25, 0.44])(
    "should read %d s at six frames a second as within",
    (delay) => {
      expect(delayReading(delay, STEP)).toBe("within");
    },
  );

  it.each([0.04, 0.46, -0.25])(
    "should read %d s at six frames a second as a different first choice",
    (delay) => {
      expect(delayReading(delay, STEP)).toBe("first choice differs");
    },
  );
});

describe("choiceVerdict", () => {
  it.each(["N", "W0"] as const)(
    "should hold the station's share at %s to one half on each side",
    (point) => {
      // Arrange
      const half = chose(51, 51);

      // Assert
      expect(choiceVerdict(point, chose(38, 64), half)).toBe("agrees");
      expect(choiceVerdict(point, chose(64, 38), half)).toBe("agrees");
      expect(choiceVerdict(point, chose(37, 65), half)).toBe("differs");
      expect(choiceVerdict(point, half, chose(65, 37))).toBe("differs");
    },
  );

  it("should hold the two sides at N to each other", () => {
    expect(choiceVerdict("N", chose(38, 64), chose(64, 38))).toBe("differs");
  });

  it("should allow only the station at P", () => {
    expect(choiceVerdict("P", chose(30, 0), chose(30, 0))).toBe("agrees");
    expect(choiceVerdict("P", chose(29, 1), chose(30, 0))).toBe("differs");
    expect(choiceVerdict("P", chose(30, 0), chose(29, 1))).toBe("differs");
  });

  it.each(["N", "W0", "P"] as const)(
    "should differ at %s as soon as one capsule chose nothing",
    (point) => {
      // Arrange: shares that agree without the capsule that chose nothing.
      const good = point === "P" ? chose(30, 0) : chose(51, 51);
      const undecided: ChoiceCounts = { ...good, none: 1 };

      // Assert
      expect(choiceVerdict(point, good, good)).toBe("agrees");
      expect(choiceVerdict(point, undecided, good)).toBe("differs");
      expect(choiceVerdict(point, good, undecided)).toBe("differs");
    },
  );

  it.each(["N", "W0", "P"] as const)(
    "should never agree on a side without capsules at %s",
    (point) => {
      expect(choiceVerdict(point, chose(0, 0), chose(0, 0))).toBe("differs");
    },
  );
});

describe("explodedOnTime", () => {
  it("should allow the explosion from 10 s to one largest frame step later", () => {
    expect(explodedOnTime(10, STEP)).toBe(true);
    expect(explodedOnTime(10 + STEP, STEP)).toBe(true);
    expect(explodedOnTime(9.9, STEP)).toBe(false);
    expect(explodedOnTime(10 + STEP + 0.01, STEP)).toBe(false);
  });
});

describe("journeyVerdict", () => {
  it("should flag 5 of 10 dockings against 10 of 10 and accept 6", () => {
    expect(journeyVerdict("station", of(10, 10), of(10, 10))).toBe("agrees");
    expect(journeyVerdict("station", of(5, 10), of(10, 10))).toBe("differs");
    expect(journeyVerdict("station", of(10, 10), of(5, 10))).toBe("differs");
    expect(journeyVerdict("station", of(6, 10), of(10, 10))).toBe("agrees");
  });

  it("should flag 24 of 30 landings against 30 of 30 and accept 25", () => {
    expect(journeyVerdict("planet", of(24, 30), of(30, 30))).toBe("differs");
    expect(journeyVerdict("planet", of(25, 30), of(30, 30))).toBe("agrees");
  });

  it("should not judge a journey that no Oolite capsule ended", () => {
    expect(journeyVerdict("station", of(0, 10), of(0, 10))).toBe(
      "not measured",
    );
    expect(journeyVerdict("station", of(10, 10), of(0, 10))).toBe(
      "not measured",
    );
    expect(journeyVerdict("planet", of(0, 30), of(0, 30))).toBe("not measured");
  });

  it("should judge a journey that only Wegolite's capsules failed to end", () => {
    expect(journeyVerdict("station", of(0, 10), of(10, 10))).toBe("differs");
  });

  it("should not judge fewer than ten valid runs on either side", () => {
    expect(journeyVerdict("station", of(9, 9), of(10, 10))).toBe(
      "not measured",
    );
    expect(journeyVerdict("station", of(10, 10), of(9, 9))).toBe(
      "not measured",
    );
    expect(journeyVerdict("planet", of(27, 27), of(30, 30))).toBe(
      "not measured",
    );
    expect(journeyVerdict("planet", of(30, 30), of(27, 27))).toBe(
      "not measured",
    );
  });
});

describe("readRandomTest", () => {
  it("should ask for one confirmation of a miss and need two for a difference", () => {
    expect(readRandomTest(true)).toBe("agrees");
    expect(readRandomTest(false)).toBe("confirm");
    expect(readRandomTest(false, true)).toBe("not confirmed");
    expect(readRandomTest(false, false)).toBe("differs");
  });
});

// Helpers

/** The rounding that the comparison of two sums of probabilities may show. */
const ROUNDING = 1e-12;

/** The capsule's mass over the ship's in the launch samples. */
const RATIO = 0.25;

/** Successes out of trials. */
function of(successes: number, trials: number): Proportion {
  return { successes, trials };
}

/** Capsules that all chose a body. */
function chose(station: number, planet: number): ChoiceCounts {
  return { station, planet, none: 0 };
}

/** The row of `HIT_CASES` with this id. */
function hitCase(id: string): HitCase {
  const found = HIT_CASES.find((row) => row.id === id);
  if (found === undefined) throw new Error(`no hit case ${id}`);
  return found;
}

/** A vector of `size` along one axis. */
function along(axis: number, size: number): Axes {
  return [axis === 0 ? size : 0, axis === 1 ? size : 0, axis === 2 ? size : 0];
}

/**
 * A launch astern at 100 m/s from a ship that flies along +y at 100 m/s: the
 * capsule leaves at (0, 100, -100) and the ship gains (0, 0, 25), each off by
 * the residual given.
 */
function launchWith(residual: {
  readonly capsule?: Axes;
  readonly recoil?: Axes;
}): LaunchReading {
  const capsule = residual.capsule ?? [0, 0, 0];
  const recoil = residual.recoil ?? [0, 0, 0];
  return {
    shipForward: [0, 1, 0],
    shipSpeed: 100,
    ejectDirection: [0, 0, -1],
    massRatio: RATIO,
    capsuleVelocity: [capsule[0], 100 + capsule[1], -100 + capsule[2]],
    shipVelocityChange: [recoil[0], recoil[1], 25 + recoil[2]],
  };
}

/** The chances of 0 to `trials` successes, built up one trial at a time. */
function bernoulliSum(trials: number, p: number): number[] {
  let chances = [1];
  for (let trial = 0; trial < trials; trial += 1) {
    const before = chances;
    chances = Array.from(
      { length: before.length + 1 },
      (_, k) => (before[k] ?? 0) * (1 - p) + (before[k - 1] ?? 0) * p,
    );
  }
  return chances;
}

/** The sum of the values. */
function total(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0);
}
