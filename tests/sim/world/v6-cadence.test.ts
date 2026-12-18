// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Cross-cadence determinism of the v6 entity field set (FOUND-21, success
 * criterion 1; plan 27-02), on the scenario of `v5-cadence.test.ts`.
 *
 * One tick-indexed scenario: the player launches and parks far from the
 * station, and two drifting ships are spawned with every v6 entity field of
 * plans 27-02 and 27-03 set away from pristine. The scenario is replayed with frame
 * deltas of 1/30, 1/60 and 1/144 s through the fixed-step accumulator (the
 * frame runner of `debris-cadence.test.ts`), and every sampled `hashWorld`
 * must be identical. The log is indexed by tick, never by frame.
 *
 * The non-vacuity case shows that the hash covers what the scenario sets: the
 * same scenario with the v6 fields at rest hashes differently, while the fields
 * are still in place at the end (nothing in the step rewrote them), but for the
 * temperature, which the NPC heat step (Phase 30, AI-16) cools.
 */

import { describe, expect, it } from "vitest";

import { DEFAULT_LASER_MOUNTS } from "../../../src/sim/combat/mounts.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import type { PlayerCombatState } from "../../../src/sim/combat/state.js";
import type { Command } from "../../../src/sim/commands.js";
import { ZERO_INTENT } from "../../../src/sim/flight/controller.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import type { StepOptions } from "../../../src/sim/flight/step.js";
import { clampFrameDelta } from "../../../src/sim/loop.js";
import { identity, vec } from "../../../src/sim/math.js";
import { stepSim } from "../../../src/sim/sim.js";
import { DT, MAX_STEPS_PER_FRAME } from "../../../src/sim/time.js";
import type { Entity, SpawnInit } from "../../../src/sim/world/entity.js";
import { MAX_ESCAPE_PODS } from "../../../src/sim/world/limits.js";
import { hashWorld } from "../../../src/sim/world/serialize.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { debrisFixture } from "../../helpers/debris-fixture.js";
import { realHullTable } from "../../helpers/hull-table.js";
import { laveFixture } from "../../helpers/lave.js";
import { realNpcFlightTable } from "../../helpers/npc-flight.js";
import { realNpcWeapons } from "../../helpers/npc-weapons.js";

const fixture = laveFixture();
const { config } = fixture;
const CADENCES = [30, 60, 144] as const;

/** Far from the station and the planet, so nothing mass-locks the player. */
const FAR = vec(1e7, 0, 0);
const WORLD_SEED = 0x27020006;
const START_TICK = 2;
const STEPS = 600;
/** The sampled ticks since the start. */
const SAMPLE_TICKS = [120, 300, 600] as const;
const SAMPLE_EVERY = 60;

const OPTIONS: StepOptions = {
  combat: {
    mounts: DEFAULT_LASER_MOUNTS,
    hulls: realHullTable(),
    npcWeapons: realNpcWeapons(),
    debris: debrisFixture(),
  },
  npcFlight: realNpcFlightTable(),
};

/** The v6 entity fields of the first ship, all away from pristine. */
const FULL_FIELDS: Partial<SpawnInit> = {
  temperature: 212.5,
  heatInsulation: 6,
  // An abandoned hulk (plan 27-03): its tick lies past the run, so nothing
  // would fire it even once Phase 32 reads it.
  hulk: true,
  selfDestructTick: START_TICK + 1200,
  escapePodsLaunched: 1,
  crew: {
    seed: [12, 200, 7, 0, 255, 99],
    originSystem: 7,
    legalStatus: 64,
    insuranceCredits: 250,
  },
};

/** The second ship carries different values. */
const SOME_FIELDS: Partial<SpawnInit> = {
  temperature: 0.25,
  heatInsulation: 0.125,
  escapePodsLaunched: MAX_ESCAPE_PODS,
  // A ship without injectors off Oolite's 1.0 (D-07, plan 27-03).
  fuelAccumulator: 0.5,
};

function spawnShip(
  world: World,
  index: number,
  fields: Partial<SpawnInit>,
  tick: number,
): Entity {
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey: index === 0 ? "adder" : "viper",
      scanClass: "CLASS_NEUTRAL",
      position: vec(FAR.x + 3000 * (index + 1), FAR.y - 400 * index, FAR.z),
      orientation: identity(),
      radius: 40,
      speed: 0,
      velocity: vec(2.5 - 5 * index, 0.75, -1.25),
      cargo: 3,
      ai: null,
      ...fields,
    },
    tick,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

interface CadenceLog {
  readonly hashes: Map<number, string>;
  endTick: number;
  /** The world at the end, to show nothing rewrote what was set. */
  world: World | undefined;
}

class V6Scenario {
  readonly state: FlightState = initFlightState(fixture.layout);
  readonly combat: PlayerCombatState = createPlayerCombatState();
  readonly log: CadenceLog = {
    hashes: new Map(),
    endTick: -1,
    world: undefined,
  };
  done = false;
  private world: World | undefined;

  /** `fields` false leaves the v6 fields pristine. */
  constructor(private readonly fields: boolean) {}

  step(): void {
    const { state, combat, log } = this;
    const tick = state.tick;
    if (tick === START_TICK) {
      state.position = FAR;
      state.orientation = identity();
      state.speed = 0;
      const world = createWorld(WORLD_SEED);
      spawnShip(world, 0, this.fields ? FULL_FIELDS : {}, tick);
      spawnShip(world, 1, this.fields ? SOME_FIELDS : {}, tick);
      this.world = world;
      log.world = world;
    }
    const commands: Command[] =
      tick === 0
        ? [{ kind: "launch" }]
        : tick === 1
          ? [{ kind: "skipLaunch" }]
          : [];
    stepSim(
      state,
      this.world,
      fixture.layout,
      config,
      ZERO_INTENT,
      commands,
      DT,
      OPTIONS,
      combat,
    );
    const world = this.world;
    if (world === undefined) return;
    const since = state.tick - START_TICK;
    const end = since >= STEPS;
    if (since % SAMPLE_EVERY === 0 || end) {
      log.hashes.set(since, hashWorld(state, world, combat));
    }
    if (end) {
      log.endTick = state.tick;
      this.done = true;
    }
  }
}

describe("the v6 entity field set replays equally at 30, 60 and 144 Hz (FOUND-21)", () => {
  const full = new Map<number, CadenceLog>(
    CADENCES.map((hz) => [hz, replay(hz, true)]),
  );
  const reference = logAt(full, 60);

  it("should give equal hashes at equal ticks, including ticks 120, 300 and 600", () => {
    for (const hz of CADENCES) {
      const log = logAt(full, hz);
      expect(sorted(log.hashes)).toEqual(sorted(reference.hashes));
      expect(log.endTick).toBe(reference.endTick);
    }
    for (const since of SAMPLE_TICKS) {
      expect(reference.hashes.has(since)).toBe(true);
    }
    expect(reference.hashes.size).toBeGreaterThanOrEqual(10);
  });

  it("should not be vacuous: the v6 fields are in the hash", () => {
    const atRest = replay(60, false);
    for (const since of SAMPLE_TICKS) {
      expect(atRest.hashes.get(since)).not.toBe(reference.hashes.get(since));
    }
  });

  it("should leave the v6 fields that nothing writes as they were set while the ships drift", () => {
    const world = reference.world;
    if (world === undefined) throw new Error("the scenario made no world");
    const [first, second] = world.store.live;
    if (first === undefined || second === undefined) {
      throw new Error("a ship is gone");
    }
    // The temperature has a writer since Phase 30 (the next case).
    expect(first).toMatchObject({
      ...FULL_FIELDS,
      temperature: first.temperature,
    });
    expect(second).toMatchObject({
      ...SOME_FIELDS,
      temperature: second.temperature,
    });
    // The ships drifted: the scenario exercised the step, not a frozen world.
    expect(first.position.x).not.toBe(FAR.x + 3000);
  });

  it("should cool the ship at 212.5 degrees and leave the one at 0.25 alone, far from the sun (AI-16)", () => {
    const world = reference.world;
    if (world === undefined) throw new Error("the scenario made no world");
    const [first, second] = world.store.live;
    if (first === undefined || second === undefined) {
      throw new Error("a ship is gone");
    }
    expect(first.temperature).toBeLessThan(212.5);
    expect(first.temperature).toBeGreaterThan(60);
    expect(second.temperature).toBe(0.25);
  });
});

// Helpers

/** The frame runner of `debris-cadence.test.ts`. */
function runFrames(hz: number, scenario: V6Scenario): void {
  let accumulator = 0;
  for (let frame = 0; !scenario.done; frame += 1) {
    if (frame > 200_000) {
      throw new Error(`v6 cadence ${String(hz)} never finished`);
    }
    accumulator += clampFrameDelta(1 / hz);
    let stepsThisFrame = 0;
    while (
      accumulator >= DT &&
      stepsThisFrame < MAX_STEPS_PER_FRAME &&
      !scenario.done
    ) {
      scenario.step();
      accumulator -= DT;
      stepsThisFrame += 1;
    }
    if (stepsThisFrame === MAX_STEPS_PER_FRAME) accumulator = 0;
  }
}

function replay(hz: number, fields: boolean): CadenceLog {
  const scenario = new V6Scenario(fields);
  runFrames(hz, scenario);
  return scenario.log;
}

function logAt(logs: Map<number, CadenceLog>, hz: number): CadenceLog {
  const log = logs.get(hz);
  if (log === undefined) throw new Error(`no log at ${String(hz)} Hz`);
  return log;
}

function sorted<T>(map: Map<number, T>): [number, T][] {
  return [...map.entries()].sort((a, b) => a[0] - b[0]);
}
