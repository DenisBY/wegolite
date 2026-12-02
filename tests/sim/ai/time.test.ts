// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The AI time base (D-11). Expected values come from Oolite: AI_THINK_INTERVAL
 * is 0.125 s (src/Core/AI.h) and the fixed step is 1/120 s.
 *
 * Wake ticks come from Oolite's strict float64 rule, never from a run of the
 * code under test: the priority AI stores `clock + delay`
 * (oolite-priorityai.js:231-241) and the engine wakes the ship only when the
 * clock is strictly greater (ShipEntity.m:2479-2482). With the clock at
 * `tick / 120`, a wake sum that is exactly `k / 120` fires on tick k + 1, and a
 * sum just below `k / 120` fires on tick k.
 */

import { describe, expect, it } from "vitest";

import {
  MAX_AI_TICK,
  THINK_INTERVAL_TICKS,
  TICKS_PER_SECOND,
  ticks,
  wakeTickAfter,
} from "../../../src/sim/ai/time.js";
import type { AiComponent, AiContext } from "../../../src/sim/ai/types.js";
import { ZERO_INTENT } from "../../../src/sim/flight/controller.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import { stepFlight } from "../../../src/sim/flight/step.js";
import { identity, vec } from "../../../src/sim/math.js";
import { DT } from "../../../src/sim/step.js";
import { MAX_UINT32 } from "../../../src/sim/world/limits.js";
import { stepWorld } from "../../../src/sim/world/step.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import { laveFixture } from "../../helpers/lave.js";

describe("the AI time base", () => {
  it("TICKS_PER_SECOND * DT is exactly one second", () => {
    expect(TICKS_PER_SECOND * DT).toBe(1);
  });

  it("MAX_AI_TICK is the world's uint32 bound, MAX_UINT32", () => {
    expect(MAX_AI_TICK).toBe(MAX_UINT32);
  });

  it("the think interval is Oolite's 0.125 s", () => {
    expect(THINK_INTERVAL_TICKS).toBe(15);
    expect(ticks(0.125)).toBe(THINK_INTERVAL_TICKS);
  });

  it("converts seconds to whole ticks, at least one", () => {
    expect(ticks(1)).toBe(120);
    expect(ticks(0.1)).toBe(12);
    expect(ticks(0)).toBe(1);
    expect(ticks(0.001)).toBe(1);
    expect(Number.isSafeInteger(ticks(1.6))).toBe(true);
  });

  it("throws RangeError for a negative or non-finite argument", () => {
    expect(() => ticks(-1)).toThrow(RangeError);
    expect(() => ticks(Number.NaN)).toThrow(RangeError);
    expect(() => ticks(Number.POSITIVE_INFINITY)).toThrow(RangeError);
    expect(() => ticks(Number.NEGATIVE_INFINITY)).toThrow(RangeError);
  });
});

/**
 * reconsiderNow's delay is `0.1 + (10 - accuracy) / 10` s
 * (oolite-priorityai.js:459-468). Each band delay is n / 120 s in exact
 * arithmetic, n = 12 * (11 - accuracy), so the strict rule gives n + 1 ticks
 * wherever the float64 sum `now / 120 + delay` lands exactly on
 * `(now + n) / 120`. It does at every start tick tested, with one exception:
 * from tick 0 at accuracy 3, `0.1 + 0.7` is 0.7999999999999999, below
 * 96 / 120 = 0.8, so tick 96 is already past it.
 */
const BAND_OFFSETS: readonly (readonly [accuracy: number, offset: number])[] = [
  [-5, 193],
  [-4, 181],
  [-3, 169],
  [-2, 157],
  [-1, 145],
  [0, 133],
  [1, 121],
  [2, 109],
  [3, 97],
  [4, 85],
  [5, 73],
  [6, 61],
  [7, 49],
  [8, 37],
  [9, 25],
  [10, 13],
];

describe("wakeTickAfter", () => {
  it("fires one tick after a wake sum that lands exactly on a tick: 0.5 s from tick 0 is tick 61", () => {
    // 0 / 120 + 0.5 is exactly 0.5 = 60 / 120, and 60 / 120 > 0.5 is false.
    expect(wakeTickAfter(0, 0.5)).toBe(61);
    // 120 / 120 + 0.5 is exactly 1.5 = 180 / 120.
    expect(wakeTickAfter(120, 0.5)).toBe(181);
  });

  it("fires on the next tick for a zero delay", () => {
    expect(wakeTickAfter(0, 0)).toBe(1);
    expect(wakeTickAfter(5, 0)).toBe(6);
    expect(wakeTickAfter(1_000_003, 0)).toBe(1_000_004);
  });

  for (const start of [7, 1_000_003, 4_294_000_000]) {
    it(`gives each reconsiderNow band delay its strict wake tick from tick ${String(start)}`, () => {
      for (const [accuracy, offset] of BAND_OFFSETS) {
        const delay = 0.1 + (10 - accuracy) / 10;
        expect([accuracy, wakeTickAfter(start, delay)]).toEqual([
          accuracy,
          start + offset,
        ]);
      }
    });
  }

  it("gives each reconsiderNow band delay its strict wake tick from tick 0, where 0.1 + 0.7 falls below 0.8", () => {
    for (const [accuracy, offset] of BAND_OFFSETS) {
      const delay = 0.1 + (10 - accuracy) / 10;
      const expected = accuracy === 3 ? 96 : offset;
      expect([accuracy, wakeTickAfter(0, delay)]).toEqual([accuracy, expected]);
    }
  });

  it("fires on the next tick for a negative or non-finite delay", () => {
    for (const delay of [
      -1,
      -Number.MIN_VALUE,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
    ]) {
      expect(wakeTickAfter(40, delay)).toBe(41);
    }
  });

  it("clamps a wake past the uint32 bound to MAX_AI_TICK", () => {
    expect(wakeTickAfter(MAX_AI_TICK - 10, 1)).toBe(MAX_AI_TICK);
    expect(wakeTickAfter(MAX_AI_TICK, 0)).toBe(MAX_AI_TICK);
    expect(wakeTickAfter(MAX_AI_TICK, Number.NaN)).toBe(MAX_AI_TICK);
    expect(wakeTickAfter(0, Number.MAX_VALUE)).toBe(MAX_AI_TICK);
  });

  it("gives MAX_AI_TICK for a nowTick outside the uint32 tick domain", () => {
    for (const now of [-1, 1.5, MAX_AI_TICK + 1, Number.NaN, Infinity]) {
      expect(wakeTickAfter(now, 1)).toBe(MAX_AI_TICK);
    }
  });
});

describe("a wake scheduled with wakeTickAfter in a real stepWorld", () => {
  it("thinks again on exactly the strict wake tick, not one tick earlier", () => {
    // Arrange: a module first due at tick 120 that, on its first think, sets
    // no further think and schedules a 0.5 s wake. 120 / 120 + 0.5 is exactly
    // 1.5 = 180 / 120, so Oolite's strict clock comparison wakes it on 181.
    const { layout, config } = laveFixture();
    const player = initFlightState(layout);
    stepFlight(player, layout, config, ZERO_INTENT, [{ kind: "launch" }], DT);
    stepFlight(
      player,
      layout,
      config,
      ZERO_INTENT,
      [{ kind: "skipLaunch" }],
      DT,
    );
    const world = createWorld(7);
    const ai: AiComponent = {
      aiKey: "test-pilot",
      params: Object.create(null) as AiComponent["params"],
      wakeTick: 0,
      nextThinkTick: 120,
    };
    const spawned = spawnEntity(
      world,
      {
        kind: "ship",
        specKey: "test-ship",
        scanClass: "CLASS_NEUTRAL",
        position: vec(0, 0, 0),
        orientation: identity(),
        radius: 50,
        speed: 0,
        ai,
      },
      player.tick,
    );
    expect(spawned.ok).toBe(true);
    const thinkTicks: number[] = [];
    const think = (ctx: AiContext): void => {
      const tick = ctx.view.tick;
      thinkTicks.push(tick);
      ctx.ai.nextThinkTick = MAX_AI_TICK;
      if (thinkTicks.length === 1) {
        ctx.ctl.scheduleWake(ctx.self, wakeTickAfter(tick, 0.5) - tick);
      }
    };
    const registry = { "test-pilot": { think } };

    // Act
    while (player.tick < 300) {
      stepFlight(player, layout, config, ZERO_INTENT, [], DT);
      stepWorld(world, player, layout, DT, registry);
    }

    // Assert
    expect(thinkTicks).toEqual([120, 181]);
  });
});
