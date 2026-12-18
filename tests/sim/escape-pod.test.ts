// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The player's escape pod through `stepSim` (Phase 31, DEATH-02, DEATH-09).
 *
 * Tick counting: E is the eject tick, the `stepSim` tick that runs the
 * command, `player.tick` at its start. The eject sets the forward shot timer
 * to 0 and the same tick's bookkeeping raises it to 1, so at the start of tick
 * E+k the timer is k. The ride lasts ticks E to E+1379 and tick E+1380 docks
 * the pod at the main station (Oolite's 10 s, `PlayerEntity.m:2678`, plus the
 * 1.5 s tail of the abandoned ship's explosion, CONTEXT D-01).
 */

import { describe, expect, it } from "vitest";

import {
  BASELINE_SHIELD_LEVEL,
  COBRA_MAX_ENERGY,
} from "../../src/sim/combat/constants.js";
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
import { rescueClockDelta } from "../../src/sim/player/escape-pod.js";
import { stepSim } from "../../src/sim/sim.js";
import { DT } from "../../src/sim/time.js";
import { createWorld } from "../../src/sim/world/world.js";
import type { World } from "../../src/sim/world/world.js";
import { laveDockGeometry } from "../helpers/dock-pose.js";
import { laveFixture } from "../helpers/lave.js";

const fixture = laveFixture();
const { config, layout } = fixture;

/** Far from the station, the planet and the sun. */
const FAR = vec(1e7, 0, 0);
const WORLD_SEED = 0x31030001;
/** Flight ticks before the eject, so E is no special tick. */
const FLIGHT_TICKS = 5;
/** The ride: ticks E to E+1379; tick E+1380 docks. */
const RIDE_TICKS = 1380;

const OPTIONS: StepOptions = {
  dock: laveDockGeometry(),
  escapePod: "working",
  combat: { mounts: DEFAULT_LASER_MOUNTS },
};

describe("stepSim with the escape pod", () => {
  it("should eject on tick E, ride to tick E+1379 and dock on tick E+1380 with the rescue's clock advance", () => {
    // Arrange
    const run = flyingRun();
    const ejectTick = run.player.tick;
    const clockAtEject = run.player.clockSeconds;
    const delta = rescueClockDelta(WORLD_SEED, ejectTick);
    // Ticks E to E+1379 each add DT; the rescue tick adds only the delta.
    let expectedClock = clockAtEject;
    for (let tick = 0; tick < RIDE_TICKS; tick += 1) expectedClock += DT;
    expectedClock += delta;

    // Act: tick E
    stepRun(run, [{ kind: "ejectEscapePod" }]);

    // Assert
    expect(run.player.mode).toBe("escapePod");
    expect(run.combat.shotTicks.fore).toBe(1);

    // Act: ticks E+1 to E+1379
    for (let k = 1; k < RIDE_TICKS; k += 1) {
      const events = stepRun(run);
      expect(run.player.mode, `tick E+${String(k)}`).toBe("escapePod");
      expect(ofKind(events, "docked"), `tick E+${String(k)}`).toEqual([]);
    }

    // Act: tick E+1380
    const rescue = stepRun(run);

    // Assert
    expect(run.player.tick).toBe(ejectTick + RIDE_TICKS + 1);
    expect(ofKind(rescue, "docked")).toEqual([
      { kind: "docked", via: "escapePod", clockDelta: delta },
    ]);
    expect(delta).toBeGreaterThanOrEqual(43200);
    expect(run.player.mode).toBe("docked");
    expect(run.combat.fwdShield).toBe(BASELINE_SHIELD_LEVEL);
    expect(run.combat.aftShield).toBe(BASELINE_SHIELD_LEVEL);
    expect(run.combat.energy).toBe(COBRA_MAX_ENERGY);
    expect(run.player.clockSeconds).toBe(expectedClock);
  });
});

// Helpers

interface Run {
  readonly player: FlightState;
  readonly combat: PlayerCombatState;
  readonly world: World;
}

/** One `stepSim` tick of `run` with `commands`. */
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

/**
 * A player in flight far from everything, in an empty world: launched, the
 * launch skipped, parked at `FAR` and flown for `FLIGHT_TICKS` ticks.
 */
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
  for (let tick = 0; tick < FLIGHT_TICKS; tick += 1) stepRun(run);
  return run;
}

function ofKind<K extends SimEvent["kind"]>(
  events: readonly SimEvent[],
  kind: K,
): Extract<SimEvent, { kind: K }>[] {
  return events.filter(
    (event): event is Extract<SimEvent, { kind: K }> => event.kind === kind,
  );
}
