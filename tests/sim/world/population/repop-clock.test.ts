// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The repopulation clock (Phase 26, plan 26-06, WORLD-19 criterion 1).
 *
 * Oolite arms `next_repopulation = randf() * 20` at every system set-up
 * (`Universe.m:1293`, `:1679`), counts it down by each frame's time and calls
 * the repopulator when it drops strictly below zero, then resets it to 20 s
 * (`Universe.m:6410-6433`): the overshoot is dropped. In ticks: a world armed
 * at tick `t` fires on the first tick strictly past `t + 20·u` seconds, then
 * every 2401 ticks (Oolite's timer, reset to 20 and counted down by 1/120 s in
 * float64, first drops below zero on the 2401st frame). The arming
 * draw `u` is the first value of the world's repopulation stream at roll 0
 * under the arming tag 0; the first fire is roll 1.
 *
 * Expected values come from that rule, written down as literals where the
 * draw decides them, never from a run of the clock.
 */

import { describe, expect, it } from "vitest";

import { createWorldLifecycle } from "../../../../src/app/session/world-lifecycle.js";
import type { WorldLifecycle } from "../../../../src/app/session/world-lifecycle.js";
import { marketSeedForSystem } from "../../../../src/sim/economy/market.js";
import { wakeTickAfter } from "../../../../src/sim/ai/time.js";
import type { SimEvent } from "../../../../src/sim/events.js";
import { ZERO_INTENT } from "../../../../src/sim/flight/controller.js";
import { initFlightState } from "../../../../src/sim/flight/state.js";
import type { FlightState } from "../../../../src/sim/flight/state.js";
import { stepFlight } from "../../../../src/sim/flight/step.js";
import type { StepOptions } from "../../../../src/sim/flight/step.js";
import { identity, vec } from "../../../../src/sim/math.js";
import type { RepopulationFacts } from "../../../../src/sim/npc/stats.js";
import {
  createRngState,
  forkSeed,
  mix32,
  rngNext,
} from "../../../../src/sim/rng.js";
import { stepSim } from "../../../../src/sim/sim.js";
import { DT } from "../../../../src/sim/time.js";
import { buildNeighbourhood } from "../../../../src/sim/world/neighbourhood.js";
import {
  repopulatorRates,
  systemFactsFrom,
} from "../../../../src/sim/world/population/plan.js";
import type { RepopulatorRates } from "../../../../src/sim/world/population/plan.js";
import { repopulate } from "../../../../src/sim/world/population/repopulate.js";
import {
  parseWorldSnapshot,
  restoreWorld,
  snapshotWorld,
} from "../../../../src/sim/world/snapshot.js";
import { createWorld } from "../../../../src/sim/world/world.js";
import type { World } from "../../../../src/sim/world/world.js";
import { aiWorldTwin } from "../../../helpers/ai-world.js";
import type { AiWorldTwin } from "../../../helpers/ai-world.js";
import { laveFixture } from "../../../helpers/lave.js";
import { galaxySystems } from "../../../helpers/population-fixtures.js";

const { system, layout, config } = laveFixture();

/** Two world seeds and the ticks a clock armed at tick 0 first fires on. */
const SEED_A = 0x1234abcd;
const SEED_B = 0x9e3779b9;
const ARMED_FROM_ZERO_A = 1242;
const ARMED_FROM_ZERO_B = 570;

/** Ticks from one fire to the next: the first tick strictly past 20 s at 120 Hz. */
const PERIOD_TICKS = 2401;

/** Lave's market seed, from which the lifecycle derives each world's seed. */
const LAVE_MARKET_SEED = marketSeedForSystem(system.id);

/** The player, far from every body, at rest. */
const FAR = vec(1e7, 0, 0);

describe("repopulate", () => {
  it.each([
    [SEED_A, ARMED_FROM_ZERO_A],
    [SEED_B, ARMED_FROM_ZERO_B],
  ])(
    "should arm the pristine clock of world %i to fire on tick %i, drawing from its repopulation stream at roll 0",
    (seed, expected) => {
      // Arrange
      const world = createWorld(seed);
      const events: SimEvent[] = [];

      // Act
      repopulate(world, repopulationFacts(), layout, 0, events);

      // Assert
      expect(world.populator).toEqual({ nextTick: expected, rolls: 0 });
      expect(expected).toBe(wakeTickAfter(0, 20 * armingDraw(seed)));
      expect(events).toEqual([]);
    },
  );

  it("should fire roll 1 on the deadline tick and not one tick before", () => {
    // Arrange
    const world = createWorld(SEED_A);
    const events: SimEvent[] = [];
    repopulate(world, repopulationFacts(), layout, 0, events);

    // Act
    repopulate(
      world,
      repopulationFacts(),
      layout,
      ARMED_FROM_ZERO_A - 1,
      events,
    );
    const before = [...events];
    repopulate(world, repopulationFacts(), layout, ARMED_FROM_ZERO_A, events);

    // Assert
    expect(before).toEqual([]);
    expect(events).toEqual([{ kind: "repopulated", roll: 1, gates: [] }]);
  });

  it("should set the next deadline 2401 ticks after a fire", () => {
    // Arrange
    const world = createWorld(SEED_A);
    repopulate(world, repopulationFacts(), layout, 0, []);

    // Act
    repopulate(world, repopulationFacts(), layout, ARMED_FROM_ZERO_A, []);

    // Assert
    expect(world.populator).toEqual({
      nextTick: ARMED_FROM_ZERO_A + PERIOD_TICKS,
      rolls: 1,
    });
  });

  it("should drop the overshoot: a late fire re-arms 2401 ticks after the tick it fires on", () => {
    // Arrange
    const world = createWorld(SEED_B);
    repopulate(world, repopulationFacts(), layout, 0, []);
    const late = ARMED_FROM_ZERO_B + 500;
    const events: SimEvent[] = [];

    // Act
    repopulate(world, repopulationFacts(), layout, late, events);

    // Assert
    expect(events).toEqual([{ kind: "repopulated", roll: 1, gates: [] }]);
    expect(world.populator).toEqual({
      nextTick: late + PERIOD_TICKS,
      rolls: 1,
    });
  });
});

describe("stepSim with repopulation facts", () => {
  it("should report each fire once, roll by roll, the second 2401 ticks after the first", () => {
    // Arrange
    const player = flyingPlayer();
    const world = createWorld(SEED_B);
    const options: StepOptions = { repopulation: repopulationFacts() };

    // Act
    const fires = stepFor(player, world, options, 2 * PERIOD_TICKS);

    // Assert
    expect(fires.map(({ roll }) => roll)).toEqual([1, 2]);
    const [first, second] = fires;
    expect(second?.tick).toBe((first?.tick ?? 0) + PERIOD_TICKS);
  });

  it("should fire first on the deadline the arming draw sets from the tick it arms on", () => {
    // Arrange
    const player = flyingPlayer();
    const world = createWorld(SEED_B);
    const options: StepOptions = { repopulation: repopulationFacts() };
    const armTick = player.tick + 1;

    // Act
    const fires = stepFor(player, world, options, PERIOD_TICKS);

    // Assert
    expect(fires).toEqual([
      {
        tick: wakeTickAfter(armTick, 20 * armingDraw(SEED_B)),
        roll: 1,
        gates: [],
      },
    ]);
  });

  it("should leave the clock pristine and report no fire without the facts", () => {
    // Arrange
    const player = flyingPlayer();
    const world = createWorld(SEED_B);

    // Act
    const fires = stepFor(player, world, {}, 2 * PERIOD_TICKS + 600);

    // Assert
    expect(fires).toEqual([]);
    expect(world.populator).toEqual({ nextTick: 0, rolls: 0 });
  });
});

describe("the clock across worlds and snapshots", () => {
  it("should start a relaunched world's clock pristine and arm it from the new world's seed", () => {
    // Arrange
    const lifecycle = createWorldLifecycle({ traffic: false });
    lifecycle.begin(LAVE_MARKET_SEED);
    firedOnce(liveWorld(lifecycle));
    lifecycle.end();

    // Act
    lifecycle.begin(LAVE_MARKET_SEED);
    const world = liveWorld(lifecycle);
    const pristine = { ...world.populator };
    repopulate(world, repopulationFacts(), layout, 0, []);

    // Assert
    expect(pristine).toEqual({ nextTick: 0, rolls: 0 });
    expect(world.populator).toEqual({
      nextTick: armedFromZero(world.worldSeed),
      rolls: 0,
    });
  });

  it("should start a Continue's world pristine, arming as its seed's first world did", () => {
    // Arrange
    const lifecycle = createWorldLifecycle({ traffic: false });
    lifecycle.begin(LAVE_MARKET_SEED);
    const first = liveWorld(lifecycle);
    repopulate(first, repopulationFacts(), layout, 0, []);
    const firstArming = first.populator.nextTick;
    firedOnce(first);
    const epoch = lifecycle.epoch;

    // Act
    lifecycle.resetForRestore(epoch);
    lifecycle.resume(LAVE_MARKET_SEED);
    const world = liveWorld(lifecycle);
    const pristine = { ...world.populator };
    repopulate(world, repopulationFacts(), layout, 0, []);

    // Assert
    expect(pristine).toEqual({ nextTick: 0, rolls: 0 });
    expect(world.populator).toEqual({ nextTick: firstArming, rolls: 0 });
  });

  it("should arm the worlds of different epochs at different ticks", () => {
    // Arrange
    const lifecycle = createWorldLifecycle({ traffic: false });
    const armings = new Set<number>();

    // Act
    for (let epoch = 1; epoch <= 4; epoch += 1) {
      lifecycle.begin(LAVE_MARKET_SEED);
      const world = liveWorld(lifecycle);
      repopulate(world, repopulationFacts(), layout, 0, []);
      armings.add(world.populator.nextTick);
      lifecycle.end();
    }

    // Assert
    expect(armings.size).toBeGreaterThan(1);
  });

  it("should fire a world restored from a snapshot between two fires on the same tick with the same roll", () => {
    // Arrange
    const live = createWorld(SEED_A);
    repopulate(live, repopulationFacts(), layout, 0, []);
    repopulate(live, repopulationFacts(), layout, ARMED_FROM_ZERO_A, []);
    const restored = restoreWorld(
      parseWorldSnapshot(JSON.parse(JSON.stringify(snapshotWorld(live)))),
    );

    // Act
    const liveFire = nextFire(live, ARMED_FROM_ZERO_A + 1);
    const restoredFire = nextFire(restored, ARMED_FROM_ZERO_A + 1);

    // Assert
    expect(restoredFire).toEqual(liveFire);
    expect(liveFire).toEqual({
      tick: ARMED_FROM_ZERO_A + PERIOD_TICKS,
      roll: 2,
    });
  });
});

describe("aiWorldTwin with repop", () => {
  it("should fire the clock of the populated world through the session's step options", () => {
    // Arrange
    const twin = aiWorldTwin({ repop: true });

    // Act
    const rolls = twinRolls(twin, PERIOD_TICKS + 1);

    // Assert
    expect(rolls).toEqual([1]);
    expect(twin.world.populator.rolls).toBe(1);
  });

  it("should leave the clock pristine without repop", () => {
    // Arrange
    const twin = aiWorldTwin();

    // Act
    const rolls = twinRolls(twin, PERIOD_TICKS + 1);

    // Assert
    expect(rolls).toEqual([]);
    expect(twin.world.populator).toEqual({ nextTick: 0, rolls: 0 });
  });

  it("should hand the system's repopulator rates to the clock's facts", () => {
    // Arrange
    const expected = repopulatorRates(
      systemFactsFrom(
        system,
        buildNeighbourhood(galaxySystems(0), system.systemIndex),
        layout,
      ),
    );

    // Act
    const twin = aiWorldTwin({ repop: true });

    // Assert
    expect(twin.options.repopulation?.rates).toEqual(expected);
  });

  it("should hand the test-only rates to the clock's facts", () => {
    // Act
    const twin = aiWorldTwin({
      repop: true,
      repopRates: (rates) => ({
        ...rates,
        incoming: { ...rates.incoming, traderFreighters: 1 },
      }),
    });

    // Assert
    expect(twin.options.repopulation?.rates.incoming.traderFreighters).toBe(1);
  });
});

// Helpers

interface Fire {
  readonly tick: number;
  readonly roll: number;
  readonly gates: readonly unknown[];
}

/** The arming draw, from the RNG primitives: purpose "repop" (code 8), roll 0, tag 0. */
function armingDraw(seed: number): number {
  return rngNext(createRngState(mix32(forkSeed(seed, 0, "repop"), 0)));
}

/**
 * Lave's repopulation facts with every rate at 0, so no gate fires: the clock
 * alone is under test here (`repopulate.test.ts` tests the gates).
 */
function repopulationFacts(): RepopulationFacts {
  const facts = systemFactsFrom(
    system,
    buildNeighbourhood([system], system.systemIndex),
    layout,
  );
  return {
    rates: noRates(repopulatorRates(facts)),
    system: facts,
    records: [],
    autoAi: new Map(),
  };
}

/** `rates` with every gate's rate at 0. */
function noRates(rates: RepopulatorRates): RepopulatorRates {
  const incoming = { ...rates.incoming };
  for (const key of Object.keys(incoming) as (keyof typeof incoming)[]) {
    incoming[key] = 0;
  }
  const outgoing = { ...rates.outgoing };
  for (const key of Object.keys(outgoing) as (keyof typeof outgoing)[]) {
    outgoing[key] = 0;
  }
  return { incoming, outgoing, shuttle: 0 };
}

/** A launched player far from every body, at rest. */
function flyingPlayer(): FlightState {
  const state = initFlightState(layout);
  stepFlight(state, layout, config, ZERO_INTENT, [{ kind: "launch" }], DT);
  stepFlight(state, layout, config, ZERO_INTENT, [{ kind: "skipLaunch" }], DT);
  state.position = FAR;
  state.orientation = identity();
  state.speed = 0;
  return state;
}

/** The tick a clock armed at tick 0 in a world of `seed` first fires on. */
function armedFromZero(seed: number): number {
  return wakeTickAfter(0, 20 * armingDraw(seed));
}

/** The live world of `lifecycle`; throws when it has none. */
function liveWorld(lifecycle: WorldLifecycle): World {
  const world = lifecycle.world;
  if (world === undefined) throw new Error("the lifecycle has no world");
  return world;
}

/** Arm `world` at tick 0 and fire it once. */
function firedOnce(world: World): void {
  repopulate(world, repopulationFacts(), layout, 0, []);
  repopulate(world, repopulationFacts(), layout, world.populator.nextTick, []);
}

/** The first fire of `world` from tick `from` on, tick by tick. */
function nextFire(
  world: World,
  from: number,
): { readonly tick: number; readonly roll: number } | undefined {
  for (let tick = from; tick <= from + PERIOD_TICKS; tick += 1) {
    const events: SimEvent[] = [];
    repopulate(world, repopulationFacts(), layout, tick, events);
    for (const event of events) {
      if (event.kind === "repopulated") return { tick, roll: event.roll };
    }
  }
  return undefined;
}

/** Step the twin `steps` ticks at rest; the rolls of its repopulated events. */
function twinRolls(twin: AiWorldTwin, steps: number): number[] {
  const rolls: number[] = [];
  for (let i = 0; i < steps; i += 1) {
    for (const event of twin.step()) {
      if (event.kind === "repopulated") rolls.push(event.roll);
    }
  }
  return rolls;
}

/** Step `steps` ticks; the repopulated events with the tick each came on. */
function stepFor(
  player: FlightState,
  world: World,
  options: StepOptions,
  steps: number,
): Fire[] {
  const fires: Fire[] = [];
  for (let i = 0; i < steps; i += 1) {
    const events = stepSim(
      player,
      world,
      layout,
      config,
      ZERO_INTENT,
      [],
      DT,
      options,
    );
    for (const event of events) {
      if (event.kind === "repopulated") {
        fires.push({ tick: player.tick, roll: event.roll, gates: event.gates });
      }
    }
  }
  return fires;
}
