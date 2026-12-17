// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Cross-cadence determinism of the player's heat and of the sun skim (QUAL-16,
 * DEATH-05, DEATH-08, Phase 30).
 *
 * Each scenario is replayed with frame deltas of 1/30, 1/60 and 1/144 s through
 * the fixed-step accumulator (the frame runner of
 * `tests/sim/world/stellar-cadence.test.ts`). The burn: the player dives nose-on
 * at the planet's centre at 350 m/s from 5,200 m, so it enters the air on the
 * way and burns up long before the ground. The skim: the player flies across the
 * sun at 350 m/s and 1.12 sun radii with Fuel Scoops, Heat Shielding and an
 * empty tank, until the tank is full. One ship without an AI drifts far away, so
 * the world is stepped too.
 *
 * The log is indexed by STEP, never by frame. Every `SAMPLE_EVERY`th step, the
 * step of the death and every step after it is hashed. Equality across the
 * cadences would miss a shift common to all three, so the death step, the cause
 * and the steps of the `fuelScooped` events are pinned as literals.
 */

import { describe, expect, it } from "vitest";

import { DEFAULT_LASER_MOUNTS } from "../../src/sim/combat/mounts.js";
import { createPlayerCombatState } from "../../src/sim/combat/state.js";
import type { PlayerCombatState } from "../../src/sim/combat/state.js";
import { ZERO_INTENT } from "../../src/sim/flight/controller.js";
import { hashFlight, initFlightState } from "../../src/sim/flight/state.js";
import type { FlightState } from "../../src/sim/flight/state.js";
import type { StepOptions } from "../../src/sim/flight/step.js";
import { clampFrameDelta } from "../../src/sim/loop.js";
import { add, identity, vec } from "../../src/sim/math.js";
import type { Vec3 } from "../../src/sim/math.js";
import {
  FUEL_CAPACITY,
  addScoopedFuel,
} from "../../src/sim/player/outfitting.js";
import { newProfile } from "../../src/sim/player/profile.js";
import type { PlayerProfile } from "../../src/sim/player/profile.js";
import { stepSim } from "../../src/sim/sim.js";
import { DT, MAX_STEPS_PER_FRAME } from "../../src/sim/time.js";
import { hashWorld } from "../../src/sim/world/serialize.js";
import { createWorld, spawnEntity } from "../../src/sim/world/world.js";
import type { World } from "../../src/sim/world/world.js";
import { debrisFixture } from "../helpers/debris-fixture.js";
import { fullHullTable } from "../helpers/hull-table.js";
import { laveFixture } from "../helpers/lave.js";
import { realNpcFlightTable } from "../helpers/npc-flight.js";

const { layout, config } = laveFixture();
const { planet, sun } = layout;
const CADENCES = [30, 60, 144] as const;

const SAMPLE_EVERY = 10;
/** The dead window the replay keeps stepping after the player's death. */
const POST_DEATH_STEPS = 60;

const COMBAT = {
  mounts: DEFAULT_LASER_MOUNTS,
  hulls: fullHullTable(),
  debris: debrisFixture(),
  collisions: true,
};

const OPTIONS: StepOptions = {
  npcFlight: realNpcFlightTable(),
  combat: COMBAT,
};

/** One flight to replay: straight along -z, the nose of the identity pose. */
interface HeatScenario {
  readonly start: Vec3;
  /** In m/s. */
  readonly speed: number;
  /** A hard bound on the steps; a death ends the replay before it. */
  readonly stepBudget: number;
  /**
   * Working Fuel Scoops and Heat Shielding, with this fuel in the tank at the
   * start, in tenths. Absent means neither item.
   */
  readonly skimFrom?: number;
}

interface Death {
  readonly step: number;
  readonly cause: string;
}

const BURN: HeatScenario = {
  start: add(planet.position, vec(0, 0, planet.radius + 5_200)),
  speed: 350,
  stepBudget: 2_000,
};

/**
 * Measured once (plan 30-02, 2026-12-17), counted from step 0: after 9.73 s, at
 * about 1,790 m. 30-RESEARCH.md, 5.3 gives 1,765 m without the sun, which adds 11
 * degrees at Lave's planet.
 */
const BURN_DEATH: Death = { step: 1167, cause: "heat/planet" };

/** Across the sun, so the distance grows by less than 300 m in the 20 s. */
const SKIM: HeatScenario = {
  start: add(sun.position, vec(1.12 * sun.radius, 0, 0)),
  speed: 350,
  stepBudget: 2_520,
  skimFrom: 0,
};

/**
 * Measured once (plan 30-04, 2026-12-17), counted from step 0, and equal to the
 * count by hand for every tenth: a step flies 350 / 120 m, so 240 steps give 7
 * tenths, and the k-th comes on the first step whose sum is strictly above k,
 * which is step `floor(240 k / 7)`.
 */
const SKIM_STEPS: readonly number[] = [
  34, 68, 102, 137, 171, 205, 240, 274, 308, 342, 377, 411, 445, 480, 514, 548,
  582, 617, 651, 685, 720, 754, 788, 822, 857, 891, 925, 960, 994, 1028, 1062,
  1097, 1131, 1165, 1200, 1234, 1268, 1302, 1337, 1371, 1405, 1440, 1474, 1508,
  1542, 1577, 1611, 1645, 1680, 1714, 1748, 1782, 1817, 1851, 1885, 1920, 1954,
  1988, 2022, 2057, 2091, 2125, 2160, 2194, 2228, 2262, 2297, 2331, 2365, 2400,
];

interface CadenceLog {
  /** The world and flight hashes of the sampled steps, by step. */
  readonly hashes: Map<number, readonly [world: string, flight: string]>;
  readonly deaths: Death[];
  /** The step of every `fuelScooped` event. */
  readonly scooped: number[];
  /** The fuel in the tank after the last step, in tenths. */
  fuel: number;
  /** The hottest the cabin was. */
  peak: number;
  steps: number;
}

class HeatReplay {
  readonly log: CadenceLog = {
    hashes: new Map(),
    deaths: [],
    scooped: [],
    fuel: 0,
    peak: 0,
    steps: 0,
  };
  private readonly player: FlightState;
  private readonly combat: PlayerCombatState = createPlayerCombatState();
  private readonly world: World = worldWithFarShip();
  private readonly stepBudget: number;
  private readonly skims: boolean;
  private profile: PlayerProfile;

  constructor({ start, speed, stepBudget, skimFrom }: HeatScenario) {
    this.stepBudget = stepBudget;
    this.skims = skimFrom !== undefined;
    this.profile = { ...newProfile(), fuel: skimFrom ?? FUEL_CAPACITY };
    this.player = {
      ...initFlightState(layout),
      mode: "inFlight",
      position: start,
      orientation: identity(),
      speed,
    };
  }

  get done(): boolean {
    const { log, stepBudget } = this;
    const died = log.deaths[0]?.step ?? Infinity;
    return log.steps >= stepBudget || log.steps > died + POST_DEATH_STEPS;
  }

  /** The step options, with the fuel of the tank as it is now. */
  private options(): StepOptions {
    if (!this.skims) return OPTIONS;
    const { fuel } = this.profile;
    return {
      ...OPTIONS,
      combat: {
        ...COMBAT,
        heatInsulation: 2,
        skim: { working: true, fuel, capacity: FUEL_CAPACITY },
      },
    };
  }

  step(): void {
    const { player, combat, world, log } = this;
    const step = log.steps;
    const events = stepSim(
      player,
      world,
      layout,
      config,
      ZERO_INTENT,
      [],
      DT,
      this.options(),
      combat,
    );
    log.steps += 1;
    for (const event of events) {
      if (event.kind === "playerDestroyed") {
        const { damage, culprit } = event.cause;
        log.deaths.push({ step, cause: `${damage}/${culprit ?? "none"}` });
      } else if (event.kind === "fuelScooped") {
        log.scooped.push(step);
        // Before the next step, as the session's router does.
        this.profile = addScoopedFuel(this.profile);
      }
    }
    log.fuel = this.profile.fuel;
    log.peak = Math.max(log.peak, combat.cabinTemp);
    if (step % SAMPLE_EVERY === 0 || log.deaths.length > 0) {
      log.hashes.set(step, [
        hashWorld(player, world, combat),
        hashFlight(player),
      ]);
    }
  }
}

describe("the burn in the planet's air across frame rates (QUAL-16, DEATH-08)", () => {
  const logs = replayAll(BURN);

  it.each(CADENCES)(
    "%i Hz: should burn up once, in the atmosphere, on the pinned step",
    (hz) => {
      expect(logAt(logs, hz).deaths).toEqual([BURN_DEATH]);
    },
  );

  it.each(CADENCES)(
    "%i Hz: should hash the world and the flight as 60 Hz does, before and after the death",
    (hz) => {
      const { hashes } = logAt(logs, hz);
      const steps = [...hashes.keys()];
      const before = steps.filter((step) => step < BURN_DEATH.step);
      const after = steps.filter((step) => step > BURN_DEATH.step);

      expect([...hashes]).toEqual([...logAt(logs, 60).hashes]);
      expect(before.length).toBeGreaterThan(100);
      expect(after).toHaveLength(POST_DEATH_STEPS);
    },
  );
});

describe("the skim over the sun across frame rates (QUAL-16, DEATH-05)", () => {
  const logs = replayAll(SKIM);

  it.each(CADENCES)(
    "%i Hz: should scoop the 70 tenths on the pinned steps and end with a full tank",
    (hz) => {
      const { scooped, fuel, deaths, peak } = logAt(logs, hz);

      expect(scooped).toEqual(SKIM_STEPS);
      expect(fuel).toBe(70);
      expect(deaths).toEqual([]);
      expect(peak).toBeLessThan(256);
    },
  );

  it.each(CADENCES)(
    "%i Hz: should hash the world and the flight as 60 Hz does, while the tank fills and after",
    (hz) => {
      const { hashes } = logAt(logs, hz);

      expect([...hashes]).toEqual([...logAt(logs, 60).hashes]);
      expect(hashes.size).toBe(SKIM.stepBudget / SAMPLE_EVERY);
    },
  );
});

// Helpers

/** One drifting ship, 1e7 m from the witchpoint and far from every body. */
function worldWithFarShip(): World {
  const world = createWorld(30);
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey: "viper",
      scanClass: "CLASS_NEUTRAL",
      position: vec(1e7, 0, 0),
      orientation: identity(),
      radius: 30,
      velocity: vec(2.5, 0.75, -1.25),
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return world;
}

function replayAll(scenario: HeatScenario): ReadonlyMap<number, CadenceLog> {
  return new Map(CADENCES.map((hz) => [hz, replay(scenario, hz)]));
}

/**
 * The frame runner of `stellar-cadence.test.ts`: clamp the frame delta, run whole
 * fixed steps, cap catch-up at `MAX_STEPS_PER_FRAME` and drop the backlog after a
 * stall.
 */
function replay(scenario: HeatScenario, hz: number): CadenceLog {
  const run = new HeatReplay(scenario);
  let accumulator = 0;
  while (!run.done) {
    accumulator += clampFrameDelta(1 / hz);
    let stepsThisFrame = 0;
    while (
      accumulator >= DT &&
      stepsThisFrame < MAX_STEPS_PER_FRAME &&
      !run.done
    ) {
      run.step();
      accumulator -= DT;
      stepsThisFrame += 1;
    }
    if (stepsThisFrame === MAX_STEPS_PER_FRAME) accumulator = 0;
  }
  return run.log;
}

function logAt(logs: ReadonlyMap<number, CadenceLog>, hz: number): CadenceLog {
  const log = logs.get(hz);
  if (log === undefined) throw new Error(`no log at ${String(hz)} Hz`);
  return log;
}
