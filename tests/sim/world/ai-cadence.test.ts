// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Cross-cadence determinism and the snapshot round trip of a populated world
 * with the priority AI on (Phase 23, plan 23-30, AI-02, D-19, FOUND-12).
 *
 * The world is the Node twin of a `?test=1&ai=1` Lave session
 * (`tests/helpers/ai-world.ts`): traders flying their trees, a trader's
 * escorts in formation, and from a fixed tick a test attacker on that trader,
 * so the thinks, the event drains, the escorts' defence and the fire path all
 * run. One tick-indexed script (the parking manoeuvre, then idle, the
 * attacker at its tick) is driven by frames arriving at 30, 60 or 144 Hz
 * through the fixed-step accumulator; the world must hash the same at every
 * sampled tick and log the same events at every cadence. The runner is a copy
 * of the one in `tests/sim/world/world-cadence.test.ts`, kept apart from the
 * code under test.
 *
 * The round trip (AI-02's "plain data that survives a snapshot round trip"):
 * mid-fight, at a tick boundary, the world goes through `snapshotWorld`, JSON
 * and `restoreWorld`; the restored world hashes as the live one, and both,
 * stepped on with the same inputs, still hash the same after ten seconds.
 *
 * The cadences are compared with each other and the restored world with the
 * live one; no hash literal is pinned (D-19).
 */

import { describe, expect, it } from "vitest";

import { TICKS_PER_SECOND } from "../../../src/sim/ai/time.js";
import { ZERO_INTENT } from "../../../src/sim/flight/controller.js";
import { clampFrameDelta } from "../../../src/sim/loop.js";
import { stepSim } from "../../../src/sim/sim.js";
import { DT, MAX_STEPS_PER_FRAME } from "../../../src/sim/time.js";
import { hashWorld } from "../../../src/sim/world/serialize.js";
import {
  parseWorldSnapshot,
  restoreWorld,
  snapshotWorld,
} from "../../../src/sim/world/snapshot.js";
import {
  PARK_TICKS,
  aiWorldTwin,
  escortsOf,
  parkingIntent,
  spawnAttacker,
  treeOf,
} from "../../helpers/ai-world.js";
import type { AiWorldTwin } from "../../helpers/ai-world.js";

/**
 * The Lave world of lifecycle epoch 1: a python trader with two escorts and
 * four more traders, all flying their trees.
 */
const EPOCH = 1;

/** The scripted step on which the attacker appears: two seconds after parking. */
const ATTACK_STEP = PARK_TICKS + 2 * TICKS_PER_SECOND;

/** Steps after parking: one simulated minute of flight, the fight included. */
const FLIGHT_STEPS = 60 * TICKS_PER_SECOND;

/** Every scripted step of the cadence scenario. */
const TOTAL_STEPS = PARK_TICKS + FLIGHT_STEPS;

/** Sample the world hash every this many steps, besides the last. */
const SAMPLE_EVERY = 60;

/** The round trip's boundary: twenty seconds into the fight. */
const SNAPSHOT_STEP = ATTACK_STEP + 20 * TICKS_PER_SECOND;

/** How long both worlds fly on after the round trip. */
const AFTER_SNAPSHOT_STEPS = 10 * TICKS_PER_SECOND;

/** A cadence run steps the populated world about nine thousand times. */
const TIMEOUT_MS = 120_000;

/** What one cadence run records, compared across cadences. */
interface CadenceLog {
  /** `hashWorld` by tick, every `SAMPLE_EVERY` steps and at the end. */
  readonly samples: Map<number, string>;
  /** The kinds of each tick's events, by tick, for every tick with events. */
  readonly events: Map<number, string>;
  /** The live AI-flown ships at the end. */
  flown: number;
  /** The `shipHit` events of the run. */
  hits: number;
}

describe("a populated world with the AI on across frame cadences (AI-02, D-19)", () => {
  it(
    "should hash the same and log the same events at 30, 60 and 144 Hz",
    () => {
      // Act
      const at30 = runAtCadence(30);
      const at60 = runAtCadence(60);
      const at144 = runAtCadence(144);

      // Assert: the scenario was not vacuous, then every cadence agrees.
      expect(at60.flown).toBeGreaterThan(3);
      expect(at60.hits).toBeGreaterThan(0);
      expect(at60.samples.size).toBeGreaterThan(TOTAL_STEPS / SAMPLE_EVERY);
      expect([...at30.samples]).toEqual([...at60.samples]);
      expect([...at144.samples]).toEqual([...at60.samples]);
      expect([...at30.events]).toEqual([...at60.events]);
      expect([...at144.events]).toEqual([...at60.events]);
    },
    TIMEOUT_MS,
  );
});

describe("a populated world with the AI on through a snapshot round trip (AI-02)", () => {
  it(
    "should restore mid-fight to the same hash and fly on identically",
    () => {
      // Arrange: the scripted scenario up to the boundary.
      const scenario = new Scenario();
      while (scenario.stepIndex < SNAPSHOT_STEP) scenario.step();
      const live = scenario.twin;
      const flown = live.world.store.live.filter((ship) => ship.ai !== null);

      // Act
      const text = JSON.stringify(snapshotWorld(live.world));
      const restored = restoreWorld(
        parseWorldSnapshot(JSON.parse(text) as unknown),
      );
      const player = structuredClone(live.state);
      const combat = structuredClone(live.combat);
      const liveAtBoundary = hashWorld(live.state, live.world, live.combat);
      const atBoundary = hashWorld(player, restored, combat);
      for (let i = 0; i < AFTER_SNAPSHOT_STEPS; i += 1) {
        scenario.step();
        stepSim(
          player,
          restored,
          live.layout,
          live.config,
          ZERO_INTENT,
          [],
          DT,
          live.options,
          combat,
        );
      }

      // Assert
      expect(flown.length).toBeGreaterThan(3);
      expect(atBoundary).toBe(liveAtBoundary);
      expect(hashWorld(player, restored, combat)).toBe(
        hashWorld(live.state, live.world, live.combat),
      );
    },
    TIMEOUT_MS,
  );
});

// Helpers

/** The tick-indexed scenario: park, fly, and the attacker at its step. */
class Scenario {
  readonly twin: AiWorldTwin = aiWorldTwin({ epoch: EPOCH });
  readonly log: CadenceLog = {
    samples: new Map(),
    events: new Map(),
    flown: 0,
    hits: 0,
  };
  stepIndex = 0;

  get done(): boolean {
    return this.stepIndex >= TOTAL_STEPS;
  }

  step(): void {
    if (this.stepIndex === ATTACK_STEP) this.attack();
    const events = this.twin.step(parkingIntent(this.stepIndex));
    this.stepIndex += 1;
    const tick = this.twin.state.tick;
    if (events.length > 0) {
      this.log.events.set(tick, events.map((event) => event.kind).join(","));
    }
    this.log.hits += events.filter((event) => event.kind === "shipHit").length;
    if (this.stepIndex % SAMPLE_EVERY === 0 || this.done) {
      this.log.samples.set(
        tick,
        hashWorld(this.twin.state, this.twin.world, this.twin.combat),
      );
    }
    if (this.done) {
      this.log.flown = this.twin.world.store.live.filter(
        (ship) => ship.ai !== null,
      ).length;
    }
  }

  /** The test attacker on the first escorted trader. */
  private attack(): void {
    const world = this.twin.world;
    const mother = world.store.live.find(
      (ship) => treeOf(ship) === "trader" && escortsOf(world, ship).length > 0,
    );
    if (mother === undefined) throw new Error("no escorted trader to attack");
    spawnAttacker(this.twin, mother, 3_000);
  }
}

/** Drive the scenario with frames at `hz` through the fixed-step accumulator. */
function runAtCadence(hz: number): CadenceLog {
  const scenario = new Scenario();
  let accumulator = 0;
  for (let frame = 0; !scenario.done; frame += 1) {
    if (frame > 200_000)
      throw new Error(`cadence ${String(hz)} never finished`);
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
