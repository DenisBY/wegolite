// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Cross-cadence determinism of the v7 entity field set (FOUND-23, success
 * criterion 1; plan 34-03), on the scenario of `v6-cadence.test.ts`.
 *
 * One tick-indexed scenario: the player launches and parks far from the
 * station, and two drifting ships are spawned, one with every v7 entity field
 * set away from pristine and one with a part of them. The scenario is replayed
 * with frame deltas of 1/30, 1/60 and 1/144 s through the fixed-step
 * accumulator (the frame runner of `debris-cadence.test.ts`), and every
 * sampled `hashWorld` must be identical. The log is indexed by tick, never by
 * frame.
 *
 * The non-vacuity case shows that the hash covers what the scenario sets: the
 * same scenario with the v7 fields at rest hashes differently, while the
 * fields are still in place at the end (nothing in the step writes them before
 * Phase 38).
 *
 * The interruption case snapshots the world at half the run, restores it from
 * the JSON text and steps on: every later sample and the final hash equal the
 * uninterrupted run's, so the v7 fields survive a snapshot in the middle.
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
import { hashWorld } from "../../../src/sim/world/serialize.js";
import {
  parseWorldSnapshot,
  restoreWorld,
  snapshotWorld,
} from "../../../src/sim/world/snapshot.js";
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
const WORLD_SEED = 0x34030007;
const START_TICK = 2;
const STEPS = 600;
/** The sampled ticks since the start. */
const SAMPLE_TICKS = [120, 300, 600] as const;
const SAMPLE_EVERY = 60;
/** Where the interruption case snapshots and restores the world. */
const HALF_RUN = STEPS / 2;

const OPTIONS: StepOptions = {
  combat: {
    mounts: DEFAULT_LASER_MOUNTS,
    hulls: realHullTable(),
    npcWeapons: realNpcWeapons(),
    debris: debrisFixture(),
  },
  npcFlight: realNpcFlightTable(),
};

/** The v7 entity fields of the first ship, all away from pristine. */
const FULL_FIELDS: Partial<SpawnInit> = {
  // Two types, the hardened one first: the order is state (D-10).
  missiles: ["EQ_HARDENED_MISSILE", "EQ_MISSILE", "EQ_MISSILE"],
  // The next launch lies past the run, so nothing would fire it even once
  // Phase 38 reads it.
  nextMissileTick: START_TICK + 4800,
  hasEcm: true,
};

/** The second ship carries a part of them: one missile, no timer, no E.C.M. */
const SOME_FIELDS: Partial<SpawnInit> = {
  missiles: ["EQ_MISSILE"],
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
  /** The world the restore replaced; undefined in a run without one. */
  replaced: World | undefined;
}

class V7Scenario {
  readonly state: FlightState = initFlightState(fixture.layout);
  readonly combat: PlayerCombatState = createPlayerCombatState();
  readonly log: CadenceLog = {
    hashes: new Map(),
    endTick: -1,
    world: undefined,
    replaced: undefined,
  };
  done = false;
  private world: World | undefined;

  /**
   * `fields` false leaves the v7 fields pristine; `interrupted` swaps the
   * world for its snapshot, restored from the JSON text, at half the run.
   */
  constructor(
    private readonly fields: boolean,
    private readonly interrupted = false,
  ) {}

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
    if (this.world === undefined) return;
    const since = state.tick - START_TICK;
    if (this.interrupted && since === HALF_RUN) {
      log.replaced = this.world;
      const text = JSON.stringify(snapshotWorld(this.world));
      this.world = restoreWorld(
        parseWorldSnapshot(JSON.parse(text) as unknown),
      );
      log.world = this.world;
    }
    const world = this.world;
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

describe("the v7 entity field set replays equally at 30, 60 and 144 Hz (FOUND-23)", () => {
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

  it("should not be vacuous: the v7 fields are in the hash", () => {
    const atRest = replay(60, false);
    for (const since of SAMPLE_TICKS) {
      expect(atRest.hashes.get(since)).not.toBe(reference.hashes.get(since));
    }
  });

  it("should leave the v7 fields as they were set while the ships drift", () => {
    const world = reference.world;
    if (world === undefined) throw new Error("the scenario made no world");
    const [first, second] = world.store.live;
    if (first === undefined || second === undefined) {
      throw new Error("a ship is gone");
    }
    expect(first).toMatchObject(FULL_FIELDS);
    expect(second).toMatchObject({
      ...SOME_FIELDS,
      nextMissileTick: 0,
      hasEcm: false,
    });
    // The ships drifted: the scenario exercised the step, not a frozen world.
    expect(first.position.x).not.toBe(FAR.x + 3000);
  });

  it("should end with the same hashes when the world is restored from a snapshot at half the run", () => {
    for (const hz of CADENCES) {
      // Act
      const interrupted = replay(hz, true, true);

      // Assert
      expect(sorted(interrupted.hashes)).toEqual(sorted(reference.hashes));
      expect(interrupted.endTick).toBe(reference.endTick);
      expect(interrupted.hashes.get(STEPS)).toBe(reference.hashes.get(STEPS));
      // This run went through the restore, which gave it another world.
      expect(interrupted.replaced).toBeDefined();
      expect(interrupted.world).not.toBe(interrupted.replaced);
      expect(interrupted.world?.store.live[0]).toMatchObject(FULL_FIELDS);
    }
    expect(reference.hashes.has(HALF_RUN)).toBe(true);
  });
});

// Helpers

/** The frame runner of `debris-cadence.test.ts`. */
function runFrames(hz: number, scenario: V7Scenario): void {
  let accumulator = 0;
  for (let frame = 0; !scenario.done; frame += 1) {
    if (frame > 200_000) {
      throw new Error(`v7 cadence ${String(hz)} never finished`);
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

function replay(hz: number, fields: boolean, interrupted = false): CadenceLog {
  const scenario = new V7Scenario(fields, interrupted);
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
