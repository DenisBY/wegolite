// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Cross-cadence determinism of the player-side v6 fields (FOUND-21, success
 * criterion 1, player half; plan 27-04). The entity fields have their own
 * replay in `tests/sim/world/v6-cadence.test.ts`.
 *
 * The scenario and the frame runner are those of
 * `tests/sim/world/v5-cadence.test.ts`: the player launches and parks far from
 * the station, two pristine ships drift, and the log is indexed by tick, never
 * by frame. The ships use only spawn fields that every v6 layout has. At the
 * start tick the player's fuel accumulator, its air resistance factor and the
 * doppelganger id (the second ship's) are set. The scenario is replayed with
 * frame deltas of 1/30, 1/60 and 1/144 s, and every sampled `hashWorld` must be
 * equal across the rates. The non-vacuity cases show that the hash covers the
 * values (the replay with them at rest hashes differently) and that no step
 * rewrote the fuel accumulator or the doppelganger id. The first step clears the
 * air resistance factor, because the player is far from the planet (Phase 30).
 *
 * The escape-pod mode has no defined step before Phase 31's producer, and
 * `stepSim` steps the world only while the player is launching or in flight,
 * so the scenario never steps in it. Instead each rate's end state is hashed
 * again in mode `"escapePod"`: the three hashes are equal, and differ from the
 * end state's hash in flight, so the mode value reaches the hash identically at
 * every rate.
 */

import { describe, expect, it } from "vitest";

import { DEFAULT_LASER_MOUNTS } from "../../src/sim/combat/mounts.js";
import { createPlayerCombatState } from "../../src/sim/combat/state.js";
import type { PlayerCombatState } from "../../src/sim/combat/state.js";
import type { Command } from "../../src/sim/commands.js";
import { ZERO_INTENT } from "../../src/sim/flight/controller.js";
import { initFlightState } from "../../src/sim/flight/state.js";
import type { FlightState } from "../../src/sim/flight/state.js";
import type { StepOptions } from "../../src/sim/flight/step.js";
import { clampFrameDelta } from "../../src/sim/loop.js";
import { identity, vec } from "../../src/sim/math.js";
import { stepSim } from "../../src/sim/sim.js";
import { DT, MAX_STEPS_PER_FRAME } from "../../src/sim/time.js";
import type { Entity } from "../../src/sim/world/entity.js";
import { NO_ENTITY } from "../../src/sim/world/ids.js";
import { hashWorld } from "../../src/sim/world/serialize.js";
import { createWorld, spawnEntity } from "../../src/sim/world/world.js";
import type { World } from "../../src/sim/world/world.js";
import { debrisFixture } from "../helpers/debris-fixture.js";
import { realHullTable } from "../helpers/hull-table.js";
import { laveFixture } from "../helpers/lave.js";
import { realNpcFlightTable } from "../helpers/npc-flight.js";
import { realNpcWeapons } from "../helpers/npc-weapons.js";

const fixture = laveFixture();
const { config } = fixture;
const CADENCES = [30, 60, 144] as const;

/** Far from the station and the planet, so nothing mass-locks the player. */
const FAR = vec(1e7, 0, 0);
const WORLD_SEED = 0x27040006;
const START_TICK = 2;
const STEPS = 600;
/** The sampled ticks since the start, as the plan names them. */
const SAMPLE_TICKS = [120, 300, 600] as const;
const SAMPLE_EVERY = 60;

const FUEL_ACCUMULATOR = 0.25;
const AIR_RESISTANCE_FACTOR = 0.5;

const OPTIONS: StepOptions = {
  combat: {
    mounts: DEFAULT_LASER_MOUNTS,
    hulls: realHullTable(),
    npcWeapons: realNpcWeapons(),
    debris: debrisFixture(),
  },
  npcFlight: realNpcFlightTable(),
};

function spawnShip(world: World, index: number, tick: number): Entity {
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
    },
    tick,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

interface CadenceLog {
  readonly hashes: Map<number, string>;
  endTick: number;
  readonly state: FlightState;
  readonly combat: PlayerCombatState;
  world: World | undefined;
  /** The second ship's id, the doppelganger when the fields are set. */
  doppelganger: number;
}

class PlayerV6Scenario {
  readonly state: FlightState = initFlightState(fixture.layout);
  readonly combat: PlayerCombatState = createPlayerCombatState();
  readonly log: CadenceLog = {
    hashes: new Map(),
    endTick: -1,
    state: this.state,
    combat: this.combat,
    world: undefined,
    doppelganger: NO_ENTITY,
  };
  done = false;
  private world: World | undefined;

  /** @param fields set the three player-side v6 values (false leaves them at rest) */
  constructor(private readonly fields: boolean) {}

  step(): void {
    const { state, combat, log } = this;
    const tick = state.tick;
    if (tick === START_TICK) {
      state.position = FAR;
      state.orientation = identity();
      state.speed = 0;
      const world = createWorld(WORLD_SEED);
      spawnShip(world, 0, tick);
      const second = spawnShip(world, 1, tick);
      log.doppelganger = second.id;
      if (this.fields) {
        combat.fuelAccumulator = FUEL_ACCUMULATOR;
        combat.airResistanceFactor = AIR_RESISTANCE_FACTOR;
        state.doppelgangerId = second.id;
      }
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

describe("the player-side v6 fields replay equally at 30, 60 and 144 Hz (FOUND-21)", () => {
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

  it("should hash differently at every sampled tick when the three values are at rest", () => {
    // Arrange
    const atRest = replay(60, false);

    // Act
    const pairs = sorted(reference.hashes).map(([since, hash]) => [
      atRest.hashes.get(since),
      hash,
    ]);

    // Assert
    expect(pairs.length).toBeGreaterThanOrEqual(10);
    for (const [rest, set] of pairs) expect(rest).not.toBe(set);
  });

  it("should leave the fuel accumulator and the doppelganger as they were set, and clear the air far from the planet", () => {
    expect(reference.doppelganger).not.toBe(NO_ENTITY);
    expect(reference.combat.fuelAccumulator).toBe(FUEL_ACCUMULATOR);
    expect(reference.combat.airResistanceFactor).toBe(0);
    expect(reference.state.doppelgangerId).toBe(reference.doppelganger);
    // The doppelganger is still a live ship of the world, and it drifted:
    // the scenario exercised the step, not a frozen world.
    const ship = reference.world?.store.live.find(
      (entity) => entity.id === reference.doppelganger,
    );
    if (ship === undefined) throw new Error("the doppelganger ship is gone");
    expect(ship.position.x).not.toBe(FAR.x + 6000);
  });

  it("should hash mode escapePod identically at every rate and unlike the mode in flight", () => {
    // Arrange
    const inFlight = new Map<number, string>();
    const inPod = new Map<number, string>();

    // Act
    for (const hz of CADENCES) {
      const { state, world, combat } = logAt(full, hz);
      const end = structuredClone(state);
      inFlight.set(hz, hashWorld(end, world, combat));
      end.mode = "escapePod";
      inPod.set(hz, hashWorld(end, world, combat));
    }

    // Assert
    expect(reference.state.mode).toBe("inFlight");
    expect(new Set(inPod.values()).size).toBe(1);
    for (const hz of CADENCES) {
      expect(inPod.get(hz)).not.toBe(inFlight.get(hz));
    }
  });
});

// Helpers

/** The frame runner of `debris-cadence.test.ts`. */
function runFrames(hz: number, scenario: PlayerV6Scenario): void {
  let accumulator = 0;
  for (let frame = 0; !scenario.done; frame += 1) {
    if (frame > 200_000) {
      throw new Error(`player v6 cadence ${String(hz)} never finished`);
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
  const scenario = new PlayerV6Scenario(fields);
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
