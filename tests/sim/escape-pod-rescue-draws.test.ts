// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The rescue's clock advance (Phase 31, DEATH-02, CONTEXT D-06, D-13).
 *
 * Oolite adds `43200 + 5400 * (ranrot_rand() & 127)` seconds to the ship clock
 * at the eject (`PlayerEntity.m:5830`): 12 hours plus 0 to 127 steps of an hour
 * and a half, so 43,200 s to 729,000 s. Wegolite draws it from the keyed,
 * stateless stream "rescue", forked from the world seed and the player's id
 * and mixed with the eject tick E, and adds it at the rescue on tick E+1380.
 * The expected values here are that rule's arithmetic, written out in the
 * test, never the output of a run.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { DEFAULT_LASER_MOUNTS } from "../../src/sim/combat/mounts.js";
import { createPlayerCombatState } from "../../src/sim/combat/state.js";
import type { PlayerCombatState } from "../../src/sim/combat/state.js";
import type { Command } from "../../src/sim/commands.js";
import type { SimEvent } from "../../src/sim/events.js";
import { ZERO_INTENT } from "../../src/sim/flight/controller.js";
import { initFlightState } from "../../src/sim/flight/state.js";
import type { FlightState } from "../../src/sim/flight/state.js";
import type { StepOptions } from "../../src/sim/flight/step.js";
import { identity, vec } from "../../src/sim/math.js";
import {
  ESCAPE_RESCUE_TICKS,
  rescueClockDelta,
  rescueDeltaForDraw,
} from "../../src/sim/player/escape-pod.js";
import { createRngState, forkSeed, mix32, rngNext } from "../../src/sim/rng.js";
import { stepSim } from "../../src/sim/sim.js";
import { DT } from "../../src/sim/time.js";
import { PLAYER_ID } from "../../src/sim/world/ids.js";
import { createWorld } from "../../src/sim/world/world.js";
import type { World } from "../../src/sim/world/world.js";
import { laveDockGeometry } from "../helpers/dock-pose.js";
import { laveFixture } from "../helpers/lave.js";

const { config, layout } = laveFixture();

/** 12 hours, in seconds. */
const SHORTEST = 43_200;
/** An hour and a half, in seconds. */
const STEP = 5_400;
/** 12 hours plus 127 steps: 8 days 10 h 30 min. */
const LONGEST = 729_000;

/** The largest double below 1: the greatest draw a stream can give. */
const BELOW_ONE = 1 - Number.EPSILON / 2;

const uint32 = fc.integer({ min: 0, max: 0xffff_ffff });

describe("rescueDeltaForDraw (PlayerEntity.m:5830)", () => {
  it.each([
    [0, SHORTEST],
    [BELOW_ONE / 128, SHORTEST],
    [1 / 128, SHORTEST + STEP],
    [0.5, SHORTEST + 64 * STEP],
    [127 / 128, LONGEST],
    [BELOW_ONE, LONGEST],
  ])("should give, for the draw %d, %i seconds", (draw, seconds) => {
    expect(rescueDeltaForDraw(draw)).toBe(seconds);
  });

  it("should be 12 hours plus a whole number of steps, 0 to 127, for any draw in [0, 1)", () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: BELOW_ONE, noNaN: true }),
        (draw) => {
          const steps = (rescueDeltaForDraw(draw) - SHORTEST) / STEP;

          expect(Number.isInteger(steps)).toBe(true);
          expect(steps).toBeGreaterThanOrEqual(0);
          expect(steps).toBeLessThanOrEqual(127);
          // Oolite's `& 127` of a uniform draw: the 128 equal parts of [0, 1).
          expect(steps).toBe(Math.floor(draw * 128));
        },
      ),
    );
  });

  it.each([Number.NaN, -0.5, 1, 2, Number.POSITIVE_INFINITY, -Infinity])(
    "should hold the draw %d, outside [0, 1), inside the range",
    (draw) => {
      const delta = rescueDeltaForDraw(draw);

      expect(Number.isInteger(delta)).toBe(true);
      expect(delta).toBeGreaterThanOrEqual(SHORTEST);
      expect(delta).toBeLessThanOrEqual(LONGEST);
    },
  );
});

describe("rescueClockDelta (the rescue stream, D-06, D-13)", () => {
  it("should be an integer from 43,200 to 729,000 on the 5,400 s grid for any seed and tick", () => {
    fc.assert(
      fc.property(uint32, uint32, (seed, tick) => {
        const delta = rescueClockDelta(seed, tick);

        expect(Number.isInteger(delta)).toBe(true);
        expect(delta).toBeGreaterThanOrEqual(SHORTEST);
        expect(delta).toBeLessThanOrEqual(LONGEST);
        expect((delta - SHORTEST) % STEP).toBe(0);
      }),
    );
  });

  it("should be the first draw of the rescue purpose of the player, keyed on the tick", () => {
    fc.assert(
      fc.property(uint32, uint32, (seed, tick) => {
        // Arrange: the stream, built here from the primitives
        const stream = createRngState(
          mix32(forkSeed(seed, PLAYER_ID, "rescue"), tick),
        );
        const expected = SHORTEST + STEP * Math.floor(rngNext(stream) * 128);

        // Act
        const delta = rescueClockDelta(seed, tick);

        // Assert
        expect(delta).toBe(expected);
        // Stateless: the same seed and tick give the same advance again.
        expect(rescueClockDelta(seed, tick)).toBe(delta);
      }),
    );
  });

  it("should reach both ends of the range over the ticks 0 to 20,000 of one seed", () => {
    const seen = new Set<number>();

    for (let tick = 0; tick <= 20_000; tick += 1) {
      seen.add(rescueClockDelta(WORLD_SEED, tick));
    }

    expect(seen.has(SHORTEST)).toBe(true);
    expect(seen.has(LONGEST)).toBe(true);
    // Every one of the 128 advances is drawn, and nothing else.
    expect(seen.size).toBe(128);
  });
});

describe("the rescue through stepSim", () => {
  it("should key the clock advance on the eject tick: an eject one tick later docks one tick later with that tick's advance", () => {
    // Arrange: the same state twice; the second flies one more tick
    const first = flyingRun();
    const second = flyingRun();
    const ejectTick = first.player.tick;
    const advance = rescueClockDelta(WORLD_SEED, ejectTick);
    const advanceLater = rescueClockDelta(WORLD_SEED, ejectTick + 1);
    // The seed tells the three keys apart: the eject tick, the next tick and
    // the rescue tick give three different advances.
    expect(advanceLater).not.toBe(advance);
    expect(
      rescueClockDelta(WORLD_SEED, ejectTick + ESCAPE_RESCUE_TICKS),
    ).not.toBe(advance);
    expect(
      rescueClockDelta(WORLD_SEED, ejectTick + 1 + ESCAPE_RESCUE_TICKS),
    ).not.toBe(advanceLater);
    stepRun(second);

    // Act
    const docked = rideToRescue(first);
    const dockedLater = rideToRescue(second);

    // Assert
    expect(docked).toEqual({
      tick: ejectTick + ESCAPE_RESCUE_TICKS,
      event: { kind: "docked", via: "escapePod", clockDelta: advance },
    });
    expect(dockedLater).toEqual({
      tick: ejectTick + 1 + ESCAPE_RESCUE_TICKS,
      event: { kind: "docked", via: "escapePod", clockDelta: advanceLater },
    });
  });
});

// Helpers

const WORLD_SEED = 0x31030003;
/** Far from the station, the planet and the sun. */
const FAR = vec(1e7, 0, 0);

const OPTIONS: StepOptions = {
  dock: laveDockGeometry(),
  escapePod: "working",
  combat: { mounts: DEFAULT_LASER_MOUNTS },
};

interface Run {
  readonly player: FlightState;
  readonly combat: PlayerCombatState;
  readonly world: World;
}

function stepRun(run: Run, commands: readonly Command[] = []): SimEvent[] {
  return stepSim(
    run.player,
    run.world,
    layout,
    config,
    ZERO_INTENT,
    commands,
    DT,
    OPTIONS,
    run.combat,
  );
}

/** A player in flight far from everything, in an empty world. */
function flyingRun(): Run {
  const run: Run = {
    player: initFlightState(layout),
    combat: createPlayerCombatState(),
    world: createWorld(WORLD_SEED),
  };
  stepRun(run, [{ kind: "launch" }]);
  stepRun(run, [{ kind: "skipLaunch" }]);
  run.player.position = FAR;
  run.player.orientation = identity();
  run.player.speed = 0;
  return run;
}

/**
 * Eject on the next tick and ride until the pod docks: the tick that docked
 * (`player.tick` at its start) and its `docked` event.
 */
function rideToRescue(run: Run): { tick: number; event: SimEvent } {
  let commands: readonly Command[] = [{ kind: "ejectEscapePod" }];
  for (let ticks = 0; ticks <= ESCAPE_RESCUE_TICKS + 1; ticks += 1) {
    const tick = run.player.tick;
    const docked = stepRun(run, commands).find(
      (event) => event.kind === "docked",
    );
    if (docked !== undefined) return { tick, event: docked };
    commands = [];
  }
  throw new Error("the pod never docked");
}
