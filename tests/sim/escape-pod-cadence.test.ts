// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Cross-cadence determinism of the escape sequence (Phase 31, DEATH-02, D-01):
 * the eject, the abandoned ship's drift and explosion and the rescue.
 *
 * The frame runner is that of `tests/sim/v6-player-cadence.test.ts`: the
 * scenario is indexed by tick, never by frame, and is replayed with frame
 * deltas of 1/30, 1/60 and 1/144 s. The player launches, parks far from the
 * station at 200 m/s beside a drifting Adder, ejects on tick `EJECT_TICK` (E)
 * and rides to the rescue. Every sampled `hashWorld` must be equal across the
 * rates, the abandoned ship must explode on tick E+1200 and the rescue must
 * dock the pod on tick E+1380 at every rate.
 *
 * Non-vacuity: the same replay with traffic off (no abandoned ship, D-02)
 * hashes differently from the eject tick to the explosion, so the hash covers
 * the abandoned ship.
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
import { hashWorld } from "../../src/sim/world/serialize.js";
import { createWorld, spawnEntity } from "../../src/sim/world/world.js";
import type { World } from "../../src/sim/world/world.js";
import { debrisFixture } from "../helpers/debris-fixture.js";
import { laveDockGeometry } from "../helpers/dock-pose.js";
import { realHullTable } from "../helpers/hull-table.js";
import { laveFixture } from "../helpers/lave.js";
import { realNpcFlightTable } from "../helpers/npc-flight.js";
import { realNpcWeapons } from "../helpers/npc-weapons.js";

const fixture = laveFixture();
const { config } = fixture;
const CADENCES = [30, 60, 144] as const;

/** Far from the station and the planet. */
const FAR = vec(1e7, 0, 0);
const WORLD_SEED = 0x31040008;
/** The tick the world is created and the player parked on. */
const START_TICK = 2;
/** E: the tick that runs the eject command. */
const EJECT_TICK = 20;
/** The abandoned ship explodes on tick E+1200 (Oolite's 10.0 s). */
const EXPLOSION_TICK = EJECT_TICK + 1200;
/** The rescue docks the pod on tick E+1380 (the 1.5 s tail, D-01). */
const RESCUE_TICK = EJECT_TICK + 1380;
const SAMPLE_EVERY = 60;

const TRAFFIC_ON: StepOptions = {
  dock: laveDockGeometry(),
  combat: {
    mounts: DEFAULT_LASER_MOUNTS,
    hulls: realHullTable(),
    npcWeapons: realNpcWeapons(),
    debris: debrisFixture(),
  },
  npcFlight: realNpcFlightTable(),
  escapePod: "working",
};

/** The same step without the `cobra3-player` row: no abandoned ship (D-02). */
const TRAFFIC_OFF: StepOptions = {
  ...TRAFFIC_ON,
  npcFlight: realNpcFlightTable().filter(
    (row) => row.specKey !== "cobra3-player",
  ),
};

interface CadenceLog {
  /** `hashWorld` after the step of each sampled tick, by that tick. */
  readonly hashes: Map<number, string>;
  /** The ticks whose step posted a `shipDestroyed`. */
  readonly explosions: number[];
  /** The ticks whose step posted a `docked`. */
  readonly rescues: number[];
  readonly state: FlightState;
}

class EscapeScenario {
  readonly state: FlightState = initFlightState(fixture.layout);
  readonly combat: PlayerCombatState = createPlayerCombatState();
  readonly log: CadenceLog = {
    hashes: new Map(),
    explosions: [],
    rescues: [],
    state: this.state,
  };
  done = false;
  private world: World | undefined;

  constructor(private readonly options: StepOptions) {}

  step(): void {
    const { state, combat, log } = this;
    const tick = state.tick;
    if (tick === START_TICK) {
      state.position = FAR;
      state.orientation = identity();
      state.speed = 200;
      this.world = worldWithAdder(tick);
    }
    const events = stepSim(
      state,
      this.world,
      fixture.layout,
      config,
      ZERO_INTENT,
      commandsAt(tick),
      DT,
      this.options,
      combat,
    );
    for (const event of events) {
      if (event.kind === "shipDestroyed") log.explosions.push(tick);
      if (event.kind === "docked") log.rescues.push(tick);
    }
    const world = this.world;
    if (world === undefined) return;
    const end = tick >= RESCUE_TICK;
    if (
      tick % SAMPLE_EVERY === 0 ||
      tick === EJECT_TICK ||
      tick === EXPLOSION_TICK - 1 ||
      tick === EXPLOSION_TICK ||
      end
    ) {
      log.hashes.set(tick, hashWorld(state, world, combat));
    }
    if (end) this.done = true;
  }
}

describe("the escape sequence replays equally at 30, 60 and 144 Hz (DEATH-02)", () => {
  const logs = new Map<number, CadenceLog>(
    CADENCES.map((hz) => [hz, replay(hz, TRAFFIC_ON)]),
  );
  const reference = logAt(logs, 60);

  it("should give equal hashes at equal ticks from the launch to the rescue", () => {
    for (const hz of CADENCES) {
      expect(sorted(logAt(logs, hz).hashes)).toEqual(sorted(reference.hashes));
    }
    for (const tick of [EJECT_TICK, EXPLOSION_TICK, RESCUE_TICK]) {
      expect(reference.hashes.has(tick)).toBe(true);
    }
    expect(reference.hashes.size).toBeGreaterThanOrEqual(20);
  });

  it("should explode the abandoned ship on tick E+1200 and dock the pod on tick E+1380 at every rate", () => {
    for (const hz of CADENCES) {
      const log = logAt(logs, hz);
      expect(log.explosions, `${String(hz)} Hz`).toEqual([EXPLOSION_TICK]);
      expect(log.rescues, `${String(hz)} Hz`).toEqual([RESCUE_TICK]);
      expect(log.state.mode).toBe("docked");
    }
  });

  it("should hash the abandoned ship: the replay without it differs from the eject tick to the tick before the explosion", () => {
    // Arrange
    const without = replay(60, TRAFFIC_OFF);

    // Act
    const during = sorted(reference.hashes).filter(
      ([tick]) => tick >= EJECT_TICK && tick < EXPLOSION_TICK,
    );

    // Assert
    expect(during.length).toBeGreaterThanOrEqual(20);
    for (const [tick, hash] of during) {
      expect(without.hashes.get(tick), `tick ${String(tick)}`).not.toBe(hash);
    }
    expect(without.explosions).toEqual([]);
    expect(without.rescues).toEqual([RESCUE_TICK]);
  });
});

// Helpers

function commandsAt(tick: number): Command[] {
  if (tick === 0) return [{ kind: "launch" }];
  if (tick === 1) return [{ kind: "skipLaunch" }];
  if (tick === EJECT_TICK) return [{ kind: "ejectEscapePod" }];
  return [];
}

/** A world with one Adder drifting 3 km from the player's parking point. */
function worldWithAdder(tick: number): World {
  const world = createWorld(WORLD_SEED);
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey: "adder",
      scanClass: "CLASS_NEUTRAL",
      position: vec(FAR.x + 3000, FAR.y, FAR.z),
      orientation: identity(),
      radius: 40,
      speed: 0,
      velocity: vec(2.5, 0.75, -1.25),
      ai: null,
    },
    tick,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return world;
}

/** The frame runner of `debris-cadence.test.ts`. */
function runFrames(hz: number, scenario: EscapeScenario): void {
  let accumulator = 0;
  for (let frame = 0; !scenario.done; frame += 1) {
    if (frame > 200_000) {
      throw new Error(`escape cadence ${String(hz)} never finished`);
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

function replay(hz: number, options: StepOptions): CadenceLog {
  const scenario = new EscapeScenario(options);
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
