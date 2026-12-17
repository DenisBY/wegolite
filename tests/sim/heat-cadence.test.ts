// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Cross-cadence determinism of the player's heat (QUAL-16, DEATH-08, Phase 30).
 *
 * Each scenario is replayed with frame deltas of 1/30, 1/60 and 1/144 s through
 * the fixed-step accumulator (the frame runner of
 * `tests/sim/world/stellar-cadence.test.ts`). The burn: the player dives nose-on
 * at the planet's centre at 350 m/s from 5,200 m, so it enters the air on the
 * way and burns up long before the ground. One ship without an AI drifts far
 * away, so the world is stepped too.
 *
 * The log is indexed by STEP, never by frame. Every `SAMPLE_EVERY`th step, the
 * step of the death and every step after it is hashed. Equality across the
 * cadences would miss a shift common to all three, so the death step and the
 * cause are pinned as literals.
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
const { planet } = layout;
const CADENCES = [30, 60, 144] as const;

const SAMPLE_EVERY = 10;
/** The dead window the replay keeps stepping after the player's death. */
const POST_DEATH_STEPS = 60;

const OPTIONS: StepOptions = {
  npcFlight: realNpcFlightTable(),
  combat: {
    mounts: DEFAULT_LASER_MOUNTS,
    hulls: fullHullTable(),
    debris: debrisFixture(),
    collisions: true,
  },
};

/** One flight to replay: straight along -z, the nose of the identity pose. */
interface HeatScenario {
  readonly start: Vec3;
  /** In m/s. */
  readonly speed: number;
  /** A hard bound on the steps; a death ends the replay before it. */
  readonly stepBudget: number;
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

interface CadenceLog {
  /** The world and flight hashes of the sampled steps, by step. */
  readonly hashes: Map<number, readonly [world: string, flight: string]>;
  readonly deaths: Death[];
  steps: number;
}

class HeatReplay {
  readonly log: CadenceLog = { hashes: new Map(), deaths: [], steps: 0 };
  private readonly player: FlightState;
  private readonly combat: PlayerCombatState = createPlayerCombatState();
  private readonly world: World = worldWithFarShip();
  private readonly stepBudget: number;

  constructor({ start, speed, stepBudget }: HeatScenario) {
    this.stepBudget = stepBudget;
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
      OPTIONS,
      combat,
    );
    log.steps += 1;
    for (const event of events) {
      if (event.kind === "playerDestroyed") {
        const { damage, culprit } = event.cause;
        log.deaths.push({ step, cause: `${damage}/${culprit ?? "none"}` });
      }
    }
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
