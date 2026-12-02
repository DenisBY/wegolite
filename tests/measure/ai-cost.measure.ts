// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The early per-tick cost reading of the priority AI (Phase 23, plan 23-30,
 * D-19, assumption A5): `npx vitest run --config vitest.measure.config.ts`.
 * A measurement, never a gate: it asserts only that the world it timed was
 * the one it meant to time.
 *
 * The world is the Node twin of a `?test=1&ai=1` session
 * (`tests/helpers/ai-world.ts`) in the busiest populated world scanned for
 * this plan: galaxy-0 system 166 at lifecycle epoch 2, the census peak of
 * 134 ships (`22-12-SUMMARY.md`), of which 81 traders and escorts fly the
 * priority AI and the rest (pirates, hunters, police) stay inert as in Phase
 * 23. The player launches, parks beside the station and idles; the AI ships
 * fly for ten simulated minutes. No fight is staged: the fight cost and the
 * D-05 soak are Phase 23.1's.
 *
 * Every `stepSim` is timed with `performance.now()`, and four parts of it are
 * timed inside, through module wrappers that change no behaviour:
 *
 * - think: every AI module's `think` and `onEvent` (`AI_REGISTRY`), wherever
 *   they run, the event drains included;
 * - steer: `steerShip`, the native steering of every flown ship;
 * - proximity: `runProximityPass`, the all-pairs proximity alert pass;
 * - fire drain: `resolveShots`, the fire queue, the hits and the kills, with
 *   the AI handlers it delivers (so they count in think too).
 *
 * It prints the mean and the 99th percentile of each, in milliseconds per
 * step, and the peak live entity count.
 */

import { describe, expect, it, vi } from "vitest";

import { TICKS_PER_SECOND } from "../../src/sim/ai/time.js";
import type { AiModule } from "../../src/sim/ai/types.js";
import { aiWorldTwin, parkPlayer, treeOf } from "../helpers/ai-world.js";

/** Milliseconds spent in each timed part during the current step. */
const clock = vi.hoisted(() => ({
  think: 0,
  steer: 0,
  proximity: 0,
  fire: 0,
}));

/** Run `body`, adding its wall time to `clock[part]`. */
const timed = vi.hoisted(
  () =>
    <T>(part: "think" | "steer" | "proximity" | "fire", body: () => T): T => {
      const start = performance.now();
      try {
        return body();
      } finally {
        clock[part] += performance.now() - start;
      }
    },
);

vi.mock("../../src/sim/ai/registry.js", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../src/sim/ai/registry.js")>();
  const wrap = (module: AiModule): AiModule => {
    const onEvent = module.onEvent;
    return Object.freeze({
      ...module,
      think: (ctx) => {
        timed("think", () => {
          module.think(ctx);
        });
      },
      ...(onEvent === undefined
        ? {}
        : {
            onEvent: (ctx, event) => {
              timed("think", () => {
                onEvent(ctx, event);
              });
            },
          }),
    } satisfies AiModule);
  };
  return {
    ...actual,
    AI_REGISTRY: Object.freeze(
      Object.fromEntries(
        Object.entries(actual.AI_REGISTRY).map(([key, module]) => [
          key,
          wrap(module),
        ]),
      ),
    ),
  };
});

vi.mock("../../src/sim/npc/dispatch.js", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../src/sim/npc/dispatch.js")>();
  return {
    ...actual,
    steerShip: (...args: Parameters<typeof actual.steerShip>) =>
      timed("steer", () => actual.steerShip(...args)),
  };
});

vi.mock("../../src/sim/npc/proximity.js", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../src/sim/npc/proximity.js")>();
  return {
    ...actual,
    runProximityPass: (...args: Parameters<typeof actual.runProximityPass>) =>
      timed("proximity", () => actual.runProximityPass(...args)),
  };
});

vi.mock("../../src/sim/combat/step.js", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../src/sim/combat/step.js")>();
  return {
    ...actual,
    resolveShots: (...args: Parameters<typeof actual.resolveShots>) =>
      timed("fire", () => actual.resolveShots(...args)),
  };
});

/** The busiest populated world scanned: g0-s166 at epoch 2 (134 ships). */
const SYSTEM_ID = "g0-s166";
const EPOCH = 2;

/** Ten simulated minutes of measured steps. */
const MEASURED_STEPS = 10 * 60 * TICKS_PER_SECOND;

/** The parts of a step reported besides the whole. */
const PARTS = ["think", "steer", "proximity", "fire"] as const;

describe("the early per-tick cost of the priority AI (D-19, A5)", () => {
  it("should time ten simulated minutes of about a hundred trader and escort AIs", () => {
    // Arrange: the parking manoeuvre is the warm-up.
    const twin = aiWorldTwin({ systemId: SYSTEM_ID, epoch: EPOCH });
    const flownAtStart = twin.world.store.live.filter(
      (ship) => treeOf(ship) !== null,
    ).length;
    parkPlayer(twin);
    const total = new Float64Array(MEASURED_STEPS);
    const parts = {
      think: new Float64Array(MEASURED_STEPS),
      steer: new Float64Array(MEASURED_STEPS),
      proximity: new Float64Array(MEASURED_STEPS),
      fire: new Float64Array(MEASURED_STEPS),
    };
    let peakLive = twin.world.store.live.length;

    // Act
    for (let i = 0; i < MEASURED_STEPS; i += 1) {
      for (const part of PARTS) clock[part] = 0;
      const start = performance.now();
      twin.step();
      total[i] = performance.now() - start;
      for (const part of PARTS) parts[part][i] = clock[part];
      peakLive = Math.max(peakLive, twin.world.store.live.length);
    }

    // Report
    const flownAtEnd = twin.world.store.live.filter(
      (ship) => treeOf(ship) !== null,
    ).length;
    const rest = total.map(
      (whole, i) =>
        whole - PARTS.reduce((sum, part) => sum + (parts[part][i] ?? 0), 0),
    );
    const rows = [
      `step: mean ${fmt(mean(total))} ms, p99 ${fmt(p99(total))} ms per step`,
      ...PARTS.map(
        (part) =>
          `${part}: mean ${fmt(mean(parts[part]))} ms, p99 ${fmt(p99(parts[part]))} ms per step`,
      ),
      `rest (the step less the four parts): mean ${fmt(mean(rest))} ms, p99 ${fmt(p99(rest))} ms per step`,
      `ships: ${String(flownAtStart)} priority AIs at the start, ${String(flownAtEnd)} at the end, peak ${String(peakLive)} live entities, ${String(MEASURED_STEPS)} measured steps (${SYSTEM_ID} epoch ${String(EPOCH)})`,
    ];
    console.log(`AI cost (Phase 23, D-19, A5)\n${rows.join("\n")}`);

    // Assert: the world measured is the one meant, and the player lived.
    expect(flownAtStart).toBeGreaterThan(70);
    expect(twin.state.mode).toBe("inFlight");
  });
});

// Helpers

function mean(values: Float64Array): number {
  let sum = 0;
  for (const value of values) sum += value;
  return sum / values.length;
}

function p99(values: Float64Array): number {
  const sorted = Float64Array.from(values).sort();
  return (
    sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.99))] ?? 0
  );
}

function fmt(ms: number): string {
  return ms.toFixed(3);
}
