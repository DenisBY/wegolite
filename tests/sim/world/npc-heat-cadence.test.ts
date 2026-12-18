// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Cross-cadence determinism of the heat and the sun skim of NPC ships (QUAL-16,
 * AI-16, Phase 30).
 *
 * Three ships without an AI stand near Lave's sun while the player waits far
 * away: a Cobra Mk III at 1.10 sun radii that heats from 60, a second one there
 * that starts at 250 degrees and burns, and an Adder with Fuel Scoops at 1.12
 * radii that flies at 300 m/s with 60 tenths in its tank, until the tank is
 * full. The scenario is replayed with frame deltas of 1/30, 1/60 and 1/144 s
 * through the fixed-step accumulator (the frame runner of
 * `tests/sim/heat-cadence.test.ts`).
 *
 * The log is indexed by STEP, never by frame. Every `SAMPLE_EVERY`th step is
 * hashed. Equality across the cadences would miss a shift common to all three,
 * so the death step and the steps on which the Adder's tank gains a tenth are
 * pinned as literals.
 */

import { describe, expect, it } from "vitest";

import { DEFAULT_LASER_MOUNTS } from "../../../src/sim/combat/mounts.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import type { PlayerCombatState } from "../../../src/sim/combat/state.js";
import { ZERO_INTENT } from "../../../src/sim/flight/controller.js";
import { hashFlight, initFlightState } from "../../../src/sim/flight/state.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import type { StepOptions } from "../../../src/sim/flight/step.js";
import { clampFrameDelta } from "../../../src/sim/loop.js";
import { add, identity, vec } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import { stepSim } from "../../../src/sim/sim.js";
import { DT, MAX_STEPS_PER_FRAME } from "../../../src/sim/time.js";
import type { Entity, SpawnInit } from "../../../src/sim/world/entity.js";
import { NO_ENTITY } from "../../../src/sim/world/ids.js";
import { hashWorld } from "../../../src/sim/world/serialize.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { rowSystemFacts } from "../../helpers/ai-facts.js";
import { fullHullTable } from "../../helpers/hull-table.js";
import { laveFixture } from "../../helpers/lave.js";
import { realNpcFlightTable } from "../../helpers/npc-flight.js";

const { layout, config } = laveFixture();
const { sun } = layout;
const CADENCES = [30, 60, 144] as const;

const SAMPLE_EVERY = 10;
/** Past the burn, which ends near 5.4 s. */
const STEPS = 720;

const OPTIONS: StepOptions = {
  npcFlight: realNpcFlightTable(),
  combat: { mounts: DEFAULT_LASER_MOUNTS, hulls: fullHullTable() },
  aiSystem: { ...rowSystemFacts(), shipKinds: scoopKinds() },
};

/**
 * Measured once (plan 30-07, 2026-12-18), counted from step 0: 5.4 s, where
 * Oolite took 5.3 s (30-RESEARCH.md, 1.5).
 */
const BURN_DEATH_STEP = 648;

/**
 * Counted by hand: an Adder's charge rate is 0.4, so a step at 300 m/s gives it
 * exactly 0.0625 of a tenth. The accumulator starts at 1, so the first tenth
 * comes on step 0, and the k-th after it on the first step whose sum is strictly
 * above k, step 16 k.
 */
const SKIM_STEPS: readonly number[] = [
  0, 16, 32, 48, 64, 80, 96, 112, 128, 144,
];

interface CadenceLog {
  /** The world and flight hashes of the sampled steps, by step. */
  readonly hashes: Map<number, readonly [world: string, flight: string]>;
  /** The steps on which a ship was destroyed, and the killers. */
  readonly deaths: [step: number, killer: number][];
  /** The steps on which the Adder's tank gained a tenth. */
  readonly scooped: number[];
  /** The Cobra's temperature at the end, heating from 60. */
  heated: number;
  /** The Adder's tank at the end, in tenths. */
  fuel: number;
}

class NpcHeatReplay {
  readonly log: CadenceLog = {
    hashes: new Map(),
    deaths: [],
    scooped: [],
    heated: 0,
    fuel: 0,
  };
  private readonly player: FlightState = farPlayer();
  private readonly combat: PlayerCombatState = createPlayerCombatState();
  private readonly world: World = createWorld(30_07);
  private readonly heater: Entity;
  private readonly skimmer: Entity;
  private steps = 0;

  constructor() {
    this.heater = spawnAt(this.world, 1.1, vec(0, 0, -1), {});
    spawnAt(this.world, 1.1, vec(0, 0, 1), { temperature: 250 });
    this.skimmer = spawnAt(this.world, 1.12, vec(1, 0, 0), {
      specKey: "adder",
      speed: 300,
      fuel: 60,
    });
  }

  get done(): boolean {
    return this.steps >= STEPS;
  }

  step(): void {
    const { player, combat, world, log } = this;
    const step = this.steps;
    const fuelBefore = this.skimmer.fuel;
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
    this.steps += 1;
    for (const event of events) {
      if (event.kind === "shipDestroyed") {
        log.deaths.push([step, event.killer]);
      }
    }
    for (let tenth = fuelBefore; tenth < this.skimmer.fuel; tenth += 1) {
      log.scooped.push(step);
    }
    log.heated = this.heater.temperature;
    log.fuel = this.skimmer.fuel;
    if (step % SAMPLE_EVERY === 0) {
      log.hashes.set(step, [
        hashWorld(player, world, combat),
        hashFlight(player),
      ]);
    }
  }
}

describe("NPC heat and skim across frame rates (QUAL-16, AI-16)", () => {
  const logs = new Map(CADENCES.map((hz) => [hz, replay(hz)]));

  it.each(CADENCES)(
    "%i Hz: should burn the hot Cobra once, on the pinned step, with nobody credited",
    (hz) => {
      expect(logAt(logs, hz).deaths).toEqual([[BURN_DEATH_STEP, NO_ENTITY]]);
    },
  );

  it.each(CADENCES)(
    "%i Hz: should fill the Adder's tank on the pinned steps and heat the other Cobra",
    (hz) => {
      const { scooped, fuel, heated } = logAt(logs, hz);

      expect(scooped).toEqual(SKIM_STEPS);
      expect(fuel).toBe(70);
      expect(heated).toBeGreaterThan(60);
      expect(heated).toBeLessThan(256);
    },
  );

  it.each(CADENCES)(
    "%i Hz: should hash the world and the flight as 60 Hz does",
    (hz) => {
      const { hashes } = logAt(logs, hz);

      expect([...hashes]).toEqual([...logAt(logs, 60).hashes]);
      expect(hashes.size).toBe(STEPS / SAMPLE_EVERY);
    },
  );
});

// Helpers

/** The player at rest 1e7 m from the witchpoint, far from every body. */
function farPlayer(): FlightState {
  return {
    ...initFlightState(layout),
    mode: "inFlight",
    position: vec(1e7, 0, 0),
    orientation: identity(),
    speed: 0,
  };
}

/** The AI facts' ship kinds: the Adder with Fuel Scoops, the Cobra without. */
function scoopKinds() {
  const [template] = rowSystemFacts().shipKinds;
  if (template === undefined) throw new Error("no ship kind to copy");
  return [
    { ...template, specKey: "adder", hasScoop: 1 },
    { ...template, specKey: "cobra3-trader", hasScoop: 0 },
  ];
}

/**
 * An inert Cobra Mk III trader (256 energy, 4 a second) `radii` sun radii from
 * the sun's centre along `direction`, facing -z, with `init` on top.
 */
function spawnAt(
  world: World,
  radii: number,
  direction: Vec3,
  init: Partial<SpawnInit>,
): Entity {
  const position: Vec3 = add(sun.position, {
    x: direction.x * radii * sun.radius,
    y: direction.y * radii * sun.radius,
    z: direction.z * radii * sun.radius,
  });
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey: "cobra3-trader",
      scanClass: "CLASS_NEUTRAL",
      position,
      orientation: identity(),
      radius: 50,
      maxEnergy: 256,
      energyRechargeRate: 4,
      ai: null,
      ...init,
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

/**
 * The frame runner of `heat-cadence.test.ts`: clamp the frame delta, run whole
 * fixed steps, cap catch-up at `MAX_STEPS_PER_FRAME` and drop the backlog after a
 * stall.
 */
function replay(hz: number): CadenceLog {
  const run = new NpcHeatReplay();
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
