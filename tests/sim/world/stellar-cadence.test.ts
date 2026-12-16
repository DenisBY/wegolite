// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Cross-cadence determinism of the contact deaths (QUAL-16, DEATH-03, Phase 29
 * plan 29-02).
 *
 * One scenario, replayed with frame deltas of 1/30, 1/60 and 1/144 s through the
 * fixed-step accumulator (the frame runner of `death-cadence.test.ts`). A Viper
 * with no AI drifts into the planet, at 350 m/s when it starts `NPC_START_M`
 * outside its reach; the player flies into the same planet nose-on at 350 m/s from
 * `PLAYER_START_M` outside its own reach, on another side of it, so the Viper
 * dies first and the two ships never touch.
 *
 * The log is indexed by STEP, never by frame. Every `SAMPLE_EVERY`th step, every
 * step with a death and every step after the player's death is hashed (the world
 * is frozen there). Equality across the cadences would miss a shift common to
 * all three, so both death steps and the player's cause are pinned as literals.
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
import { add, identity, scale, vec } from "../../../src/sim/math.js";
import { PLAYER_COLLISION_RADIUS_M } from "../../../src/sim/npc/stats.js";
import { stepSim } from "../../../src/sim/sim.js";
import { DT, MAX_STEPS_PER_FRAME } from "../../../src/sim/time.js";
import { NO_ENTITY } from "../../../src/sim/world/ids.js";
import { hashWorld } from "../../../src/sim/world/serialize.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { debrisFixture } from "../../helpers/debris-fixture.js";
import { fullHullTable } from "../../helpers/hull-table.js";
import { laveFixture } from "../../helpers/lave.js";
import { realNpcFlightTable } from "../../helpers/npc-flight.js";

const { layout, config } = laveFixture();
const CADENCES = [30, 60, 144] as const;

const APPROACH_SPEED = 350;
const NPC_RADIUS = 30;
const NPC_START_M = 300;
const PLAYER_START_M = 600;
/** From the planet's centre to the player (its nose, -Z, points back at it). */
const PLAYER_SIDE = vec(0, 0, 1);
const NPC_SIDE = vec(0, 1, 0);

const SAMPLE_EVERY = 10;
/** The dead window the replay keeps stepping after the player's death. */
const POST_DEATH_STEPS = 60;
/** A hard bound: the player's death must come well before it. */
const STEP_BUDGET = 1_000;

/**
 * Measured once (plan 29-02, 2026-12-16), counted from step 0. The player covers
 * 350 / 120 m a step, so 206 steps take it past its 600 m; the Viper's thrust
 * brakes its drift, so its 300 m take longer than the 103 steps of 350 m/s.
 */
const DEATHS: readonly Death[] = [
  { step: 140, victim: "viper", cause: `killer ${String(NO_ENTITY)}` },
  { step: 205, victim: "player", cause: "stellar/planet" },
];

const OPTIONS: StepOptions = {
  npcFlight: realNpcFlightTable(),
  combat: {
    mounts: DEFAULT_LASER_MOUNTS,
    hulls: fullHullTable(),
    debris: debrisFixture(),
    collisions: true,
  },
};

interface Death {
  readonly step: number;
  readonly victim: string;
  readonly cause: string;
}

interface CadenceLog {
  /** The world and flight hashes of the sampled steps, by step. */
  readonly hashes: Map<number, readonly [world: string, flight: string]>;
  readonly deaths: Death[];
  steps: number;
}

class ContactScenario {
  readonly log: CadenceLog = { hashes: new Map(), deaths: [], steps: 0 };
  private readonly player: FlightState = playerOnApproach();
  private readonly combat: PlayerCombatState = createPlayerCombatState();
  private readonly world: World = worldWithApproachingShip();
  private playerDeathStep = -1;

  get done(): boolean {
    const { log, playerDeathStep } = this;
    return (
      log.steps >= STEP_BUDGET ||
      (playerDeathStep >= 0 && log.steps > playerDeathStep + POST_DEATH_STEPS)
    );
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
    const deathsBefore = log.deaths.length;
    for (const event of events) {
      if (event.kind === "shipDestroyed") {
        log.deaths.push({
          step,
          victim: event.specKey,
          cause: `killer ${String(event.killer)}`,
        });
      } else if (event.kind === "playerDestroyed") {
        this.playerDeathStep = step;
        log.deaths.push({
          step,
          victim: "player",
          cause: `${event.cause.damage}/${event.cause.culprit ?? "none"}`,
        });
      }
    }
    if (
      step % SAMPLE_EVERY === 0 ||
      log.deaths.length > deathsBefore ||
      this.playerDeathStep >= 0
    ) {
      log.hashes.set(step, [
        hashWorld(player, world, combat),
        hashFlight(player),
      ]);
    }
  }
}

const logs = new Map<number, CadenceLog>(
  CADENCES.map((hz) => [hz, replay(hz)]),
);

describe("the contact deaths across frame rates (QUAL-16, DEATH-03)", () => {
  it.each(CADENCES)(
    "%i Hz: should destroy the Viper and then the player on the pinned steps",
    (hz) => {
      expect(logAt(hz).deaths).toEqual(DEATHS);
    },
  );

  it.each(CADENCES)(
    "%i Hz: should hash the world and the flight as 60 Hz does at every sampled step",
    (hz) => {
      const log = logAt(hz);

      expect([...log.hashes]).toEqual([...logAt(60).hashes]);
      expect(log.hashes.size).toBeGreaterThan(POST_DEATH_STEPS);
    },
  );
});

// Helpers

function playerOnApproach(): FlightState {
  const player = initFlightState(layout);
  const reach = layout.planet.radius + PLAYER_COLLISION_RADIUS_M;
  player.mode = "inFlight";
  player.position = add(
    layout.planet.position,
    scale(PLAYER_SIDE, reach + PLAYER_START_M),
  );
  player.orientation = identity();
  player.speed = APPROACH_SPEED;
  return player;
}

function worldWithApproachingShip(): World {
  const world = createWorld(29);
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey: "viper",
      scanClass: "CLASS_NEUTRAL",
      position: add(
        layout.planet.position,
        scale(NPC_SIDE, layout.planet.radius + NPC_RADIUS + NPC_START_M),
      ),
      orientation: identity(),
      radius: NPC_RADIUS,
      maxEnergy: 180,
      cargo: 40,
      velocity: scale(NPC_SIDE, -APPROACH_SPEED),
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return world;
}

/**
 * The frame runner of `death-cadence.test.ts`: clamp the frame delta, run whole
 * fixed steps, cap catch-up at `MAX_STEPS_PER_FRAME` and drop the backlog after a
 * stall.
 */
function replay(hz: number): CadenceLog {
  const scenario = new ContactScenario();
  let accumulator = 0;
  while (!scenario.done) {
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
  return scenario.log;
}

function logAt(hz: number): CadenceLog {
  const log = logs.get(hz);
  if (log === undefined) throw new Error(`no log at ${String(hz)} Hz`);
  return log;
}
