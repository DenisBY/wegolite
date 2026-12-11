// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Cross-cadence determinism of the full-traffic world with combat and
 * repopulation (QUAL-12, Phase 26 plan 26-14): a populated anarchy with the
 * priority AI, fire, collisions and repopulation on hashes and logs the same
 * at 30, 60 and 144 Hz and over two 60 Hz runs.
 *
 * The world is the Node twin of a session in Onisqu (`g0-s219`, government 0)
 * at lifecycle epoch 1 (`tests/helpers/ai-world.ts`). The player is the undying
 * listener of the fight twin (`tests/sim/ai/scenarios/fight-twin.scenario.test.ts`):
 * it carries food, parks clear of the dock, then rests `LISTENER_METRES` from a
 * pirate group leader, so the pirates fight it, and before every step its energy
 * and both shields are restored to full. That restore is a Node-only state
 * write, so this file pins no hash: the runs are compared with each other only.
 *
 * Non-vacuity: every run must fire the repopulation clock at least twice,
 * create at least one group and log shots, and the same run without the
 * repopulation facts must hash differently after the first fire.
 */

import { beforeAll, describe, expect, it } from "vitest";

import {
  BASELINE_SHIELD_LEVEL,
  COBRA_MAX_ENERGY,
} from "../../../../src/sim/combat/constants.js";
import type { SimEvent } from "../../../../src/sim/events.js";
import { clampFrameDelta } from "../../../../src/sim/loop.js";
import type { Vec3 } from "../../../../src/sim/math.js";
import { DT, MAX_STEPS_PER_FRAME } from "../../../../src/sim/time.js";
import type { RepopulatorRates } from "../../../../src/sim/world/population/plan.js";
import { hashWorld } from "../../../../src/sim/world/serialize.js";
import type { World } from "../../../../src/sim/world/world.js";
import {
  PARK_TICKS,
  aiWorldTwin,
  parkingIntent,
  placePlayerNear,
} from "../../../helpers/ai-world.js";
import type { AiWorldTwin } from "../../../helpers/ai-world.js";

/** Onisqu, a galaxy-0 anarchy. */
const ONISQU = "g0-s219";

/** The scripted step on which the listener is placed: right after parking. */
const PLACE_STEP = PARK_TICKS;

/** Where the listener rests from the pirate leader, inside scanner range. */
const LISTENER_METRES = 8_000;

/** The listener's cargo: what makes it a pirate's victim. */
const LISTENER_CARGO = { food: 20 };

/**
 * The steps of a run. The clock's first fire comes within 20 s (2400 ticks) of
 * its arming and the next ones every 2401 ticks, so this holds at least two.
 */
const TOTAL_STEPS = 7_500;

/** The fires every run must see. */
const MIN_FIRES = 2;

/** Sample the world hash every this many steps, besides the last. */
const SAMPLE_EVERY = 60;

/**
 * The incoming freighter gate's rate in this test. A gate creates a group when
 * its draw is below its rate, so 1 always does. The system's own rates leave
 * most fires without a group (the first created one of 26-12's session is its
 * fourth, at tick 8565), so a natural run would say nothing about creation.
 */
const CERTAIN_FREIGHTER_RATE = 1;

/** A run steps a world of about a hundred ships 7,500 times: 27 s alone. */
const TIMEOUT_MS = 900_000;

describe("an anarchy with full traffic, fire and repopulation (QUAL-12)", () => {
  /** The 60 Hz run the others are compared with. */
  let first: RunLog;
  beforeAll(() => {
    first = runAtCadence(60);
  }, TIMEOUT_MS);

  it(
    "should hash and log the same over two runs and at 30, 60 and 144 Hz",
    () => {
      // Act
      const second = runAtCadence(60);
      const at30 = runAtCadence(30);
      const at144 = runAtCadence(144);

      // Assert: every cadence fired the clock, created a group and fought.
      for (const log of [first, second, at30, at144]) {
        expect(log.fireTicks.length).toBeGreaterThanOrEqual(MIN_FIRES);
        expect(log.created).toBeGreaterThan(0);
        expect(log.shots).toBeGreaterThan(0);
      }
      expect(first.samples.size).toBe(TOTAL_STEPS / SAMPLE_EVERY);
      for (const log of [second, at30, at144]) {
        expect([...log.samples]).toEqual([...first.samples]);
        expect([...log.events]).toEqual([...first.events]);
      }
    },
    TIMEOUT_MS,
  );

  it(
    "should hash differently from the same run without repopulation after the first fire",
    () => {
      // Arrange
      const [firstFire] = first.fireTicks;
      if (firstFire === undefined) throw new Error("the clock never fired");

      // Act
      const without = runAtCadence(60, false);

      // Assert
      expect(without.fireTicks).toEqual([]);
      const later = [...first.samples].filter(([tick]) => tick > firstFire);
      expect(later.length).toBeGreaterThan(0);
      for (const [tick, hash] of later) {
        expect(without.samples.get(tick)).toBeDefined();
        expect(without.samples.get(tick)).not.toBe(hash);
      }
    },
    TIMEOUT_MS,
  );
});

// Helpers

/** What one run records, compared across runs and cadences. */
interface RunLog {
  /** `hashWorld` by tick, every `SAMPLE_EVERY` steps and at the end. */
  readonly samples: Map<number, string>;
  /** Each tick's events in full, by tick, for every tick with events. */
  readonly events: Map<number, string>;
  /** The ticks the repopulation clock fired on. */
  readonly fireTicks: number[];
  /** The groups the fires created or queued. */
  created: number;
  /** The shots fired, by anyone. */
  shots: number;
}

/** The step-indexed run: park, rest beside the pirate leader, take its fire. */
class Scenario {
  readonly twin: AiWorldTwin;
  readonly log: RunLog = {
    samples: new Map(),
    events: new Map(),
    fireTicks: [],
    created: 0,
    shots: 0,
  };
  private stepIndex = 0;

  constructor(repop: boolean) {
    this.twin = aiWorldTwin({
      systemId: ONISQU,
      repop,
      repopRates: withCertainFreighters,
      playerCargo: LISTENER_CARGO,
    });
  }

  get done(): boolean {
    return this.stepIndex >= TOTAL_STEPS;
  }

  step(): void {
    const { twin, log } = this;
    if (this.stepIndex === PLACE_STEP) {
      placePlayerNear(
        twin,
        lowestPirateLeaderPosition(twin.world),
        LISTENER_METRES,
      );
    }
    twin.combat.energy = COBRA_MAX_ENERGY;
    twin.combat.fwdShield = BASELINE_SHIELD_LEVEL;
    twin.combat.aftShield = BASELINE_SHIELD_LEVEL;
    const events = twin.step(parkingIntent(this.stepIndex));
    this.stepIndex += 1;
    if (twin.state.mode === "dead") throw new Error("the listener died");
    const { tick } = twin.state;
    if (events.length > 0) log.events.set(tick, JSON.stringify(events));
    this.collect(events, tick);
    if (this.stepIndex % SAMPLE_EVERY === 0 || this.done) {
      log.samples.set(tick, hashWorld(twin.state, twin.world, twin.combat));
    }
  }

  /** Count the run's evidence. */
  private collect(events: readonly SimEvent[], tick: number): void {
    for (const event of events) {
      if (event.kind === "laserFired") this.log.shots += 1;
      if (event.kind !== "repopulated") continue;
      this.log.fireTicks.push(tick);
      this.log.created += event.gates.filter(
        ({ outcome }) => outcome === "created",
      ).length;
    }
  }
}

/** `rates` with the incoming freighter gate certain to pass. */
function withCertainFreighters(rates: RepopulatorRates): RepopulatorRates {
  return {
    ...rates,
    incoming: { ...rates.incoming, traderFreighters: CERTAIN_FREIGHTER_RATE },
  };
}

/** Where the lowest-id live pirate that leads a group is. */
function lowestPirateLeaderPosition(world: World): Vec3 {
  const leaderIds = new Set(world.groups.map(({ leader }) => leader));
  const [leader] = world.store.live
    .filter(
      (ship) =>
        leaderIds.has(ship.id) &&
        !ship.dead &&
        (ship.role ?? "").startsWith("pirate"),
    )
    .sort((a, b) => a.id - b.id);
  if (leader === undefined) throw new Error("the world holds no pirate leader");
  return leader.position;
}

/** Drive the run with frames at `hz` through the fixed-step accumulator. */
function runAtCadence(hz: number, repop = true): RunLog {
  const scenario = new Scenario(repop);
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
