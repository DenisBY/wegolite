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
 * The populated fight (Phase 23.1, CBT-19, plan 23.1-20, R1-M2): the Lave
 * world of lifecycle epoch 19, where a pirate pack attacks a python trader
 * within the first minute and the trader pays it off under fire, flies with
 * NPC fire on as ordinary play does
 * (every priority ship carries the priority `fire` param from its creation,
 * `createPriorityAi`, the A3 rule) and no attacker is added. The player is the
 * undying listener of plan 23.1-18: it parks, and before every step its
 * energy and both shields are restored to full through `twin.combat`. The
 * fight must log a pirate-role shot and a pirate hit on a trader-role ship,
 * then hash and log the same at 30, 60 and 144 Hz.
 *
 * The populated police fight (Phase 25, plan 25-15, AI-04): the Lave world of
 * lifecycle epoch 1, whose police fly their trees since plan 25-15. The
 * player rests 15 km from the space-lane patrol's leader with a legal status
 * over 50, as the same undying listener; the fight must log a police shot,
 * keep a status above 0, then hash and log the same at 30, 60 and 144 Hz.
 *
 * The staged abandonment (Phase 33, plan 33-02, AI-10, AI-17, QUAL-16): in the
 * Lave world of lifecycle epoch 1 a pirate's laser hit makes a trader abandon
 * ship (`tests/helpers/staged-abandonment.ts`). Its escape capsule flies the
 * shuttle AI for 1,500 steps after the hit, beside the hulk it left; the run
 * must end with that one capsule on its way to a station or a planet, then
 * hash and log the same at 30, 60 and 144 Hz. It stops far short of the
 * docking, which takes 34,000 to 99,000 ticks.
 *
 * The cadences are compared with each other and the restored world with the
 * live one; no hash literal is pinned (D-19). The populated fight pins none
 * either (R2-H1): the restore is a Node-only state write the browser hook
 * cannot repeat, so the phase's pinned populated-fight literal lives in
 * `tests/app/session/tick-parity.test.ts`, built from session commands only.
 */

import { describe, expect, it } from "vitest";

import { readSlot } from "../../../src/sim/ai/priority/state.js";
import { SHUTTLE_TREE_ID } from "../../../src/sim/ai/priority/trees.js";
import { TICKS_PER_SECOND } from "../../../src/sim/ai/time.js";
import {
  BASELINE_SHIELD_LEVEL,
  COBRA_MAX_ENERGY,
} from "../../../src/sim/combat/constants.js";
import { ZERO_INTENT } from "../../../src/sim/flight/controller.js";
import { clampFrameDelta } from "../../../src/sim/loop.js";
import { stepSim } from "../../../src/sim/sim.js";
import { DT, MAX_STEPS_PER_FRAME } from "../../../src/sim/time.js";
import type { Entity } from "../../../src/sim/world/entity.js";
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
  placePlayerNear,
  spawnAttacker,
  treeOf,
} from "../../helpers/ai-world.js";
import type { AiWorldTwin } from "../../helpers/ai-world.js";
import {
  ABANDON_TICK,
  STEPS_TO_HIT,
  capsulesOf,
  stageFightForHitAt,
} from "../../helpers/staged-abandonment.js";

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

/**
 * The Lave world of lifecycle epoch 19: a pirate pack of five (ids 123 to
 * 127) closes on python trader 103 at the world's start. Epoch 25 served until
 * plan 24-13: its trader now drops the demanded pods at tick 192 and its pack
 * breaks off before the first shot.
 */
const FIGHT_EPOCH = 19;

/**
 * Steps of the populated fight: the parking manoeuvre, then idle. Measured
 * once (scratch run, plan 24-13): the first pirate shot came at tick 697, the
 * trader's first pod at tick 808 and the first pirate hit on the python at tick
 * 997; 3000 steps hold all three with margin.
 */
const FIGHT_STEPS = 3_000;

/**
 * The Lave world of lifecycle epoch 1: a space-lane patrol of four Vipers
 * (ids 124 to 127, leader 124) and the station patrol (128).
 */
const POLICE_EPOCH = 1;

/** The player's distance from the patrol's leader: inside its scanner. */
const PATROL_METRES = 15_000;

/** The player's legal status: a fugitive (over 50). */
const WANTED_STATUS = 64;

/** Steps of the populated police fight, from the world's start. */
const POLICE_STEPS = 3_600;

/** Steps of the staged abandonment after the tick of the hit. */
const CAPSULE_STEPS = 1_500;

/** Every step of the staged abandonment: the three to the hit, then the flight. */
const ABANDONMENT_STEPS = STEPS_TO_HIT + CAPSULE_STEPS;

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
      const at30 = runAtCadence(30, () => new Scenario());
      const at60 = runAtCadence(60, () => new Scenario());
      const at144 = runAtCadence(144, () => new Scenario());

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

describe("a populated fight with pirates firing on traders across frame cadences (CBT-19, plan 23.1-20)", () => {
  it(
    "should log pirate shots and pirate hits on a trader, and hash and log the same at 30, 60 and 144 Hz",
    () => {
      // Act
      const at30 = runAtCadence(30, () => new FightScenario());
      const at60 = runAtCadence(60, () => new FightScenario());
      const at144 = runAtCadence(144, () => new FightScenario());

      // Assert: a fight on every cadence, then every cadence agrees.
      for (const log of [at30, at60, at144]) {
        expect(log.pirateShots).toBeGreaterThan(0);
        expect(log.pirateHitsOnTraders).toBeGreaterThan(0);
      }
      expect(at60.samples.size).toBe(FIGHT_STEPS / SAMPLE_EVERY);
      expect([...at30.samples]).toEqual([...at60.samples]);
      expect([...at144.samples]).toEqual([...at60.samples]);
      expect([...at30.events]).toEqual([...at60.events]);
      expect([...at144.events]).toEqual([...at60.events]);
    },
    TIMEOUT_MS,
  );
});

describe("a populated police patrol firing on a wanted player across frame cadences (AI-04, plan 25-15)", () => {
  it(
    "should log police shots, keep the status, and hash and log the same at 30, 60 and 144 Hz",
    () => {
      // Act
      const at30 = runAtCadence(30, () => new PoliceScenario());
      const at60 = runAtCadence(60, () => new PoliceScenario());
      const at144 = runAtCadence(144, () => new PoliceScenario());

      // Assert: a police fight on every cadence, then every cadence agrees.
      for (const log of [at30, at60, at144]) {
        expect(log.policeShots).toBeGreaterThan(0);
        expect(log.status).toBeGreaterThan(0);
      }
      expect(at60.samples.size).toBe(POLICE_STEPS / SAMPLE_EVERY);
      expect([...at30.samples]).toEqual([...at60.samples]);
      expect([...at144.samples]).toEqual([...at60.samples]);
      expect([...at30.events]).toEqual([...at60.events]);
      expect([...at144.events]).toEqual([...at60.events]);
    },
    TIMEOUT_MS,
  );
});

describe("a populated fight whose victim abandons ship across frame cadences (AI-10, AI-17, QUAL-16)", () => {
  it(
    "should launch one capsule on the shuttle AI, and hash and log the same at 30, 60 and 144 Hz",
    () => {
      // Act
      const at30 = runAtCadence(30, () => new CapsuleScenario());
      const at60 = runAtCadence(60, () => new CapsuleScenario());
      const at144 = runAtCadence(144, () => new CapsuleScenario());

      // Assert: one capsule under way on every cadence, then every cadence agrees.
      for (const log of [at30, at60, at144]) {
        expect(log.capsules).toEqual([
          { tree: SHUTTLE_TREE_ID, hasDestination: true },
        ]);
        expect(log.victim).toEqual({ hulk: true, dead: false });
      }
      expect(at60.samples.size).toBe(
        Math.ceil(ABANDONMENT_STEPS / SAMPLE_EVERY),
      );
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

/** What one populated-fight run records, compared across cadences. */
interface FightLog {
  /** `hashWorld` by tick, every `SAMPLE_EVERY` steps and at the end. */
  readonly samples: Map<number, string>;
  /** The kinds of each tick's events, by tick, for every tick with events. */
  readonly events: Map<number, string>;
  /** `laserFired` with `playerShot: false` from a pirate-role ship. */
  pirateShots: number;
  /** `shipHit` from a pirate-role ship on a trader-role ship. */
  pirateHitsOnTraders: number;
}

/** The populated fight: park, then idle; the listener restored before every step. */
class FightScenario {
  readonly twin: AiWorldTwin = aiWorldTwin({ epoch: FIGHT_EPOCH });
  readonly log: FightLog = {
    samples: new Map(),
    events: new Map(),
    pirateShots: 0,
    pirateHitsOnTraders: 0,
  };
  stepIndex = 0;
  /** The role of every ship seen live, by id (ids are never reused). */
  private readonly roles = new Map<number, string>();

  get done(): boolean {
    return this.stepIndex >= FIGHT_STEPS;
  }

  step(): void {
    // The undying listener (plan 23.1-18, R1-M2): a Node-only state write.
    this.twin.combat.energy = COBRA_MAX_ENERGY;
    this.twin.combat.fwdShield = BASELINE_SHIELD_LEVEL;
    this.twin.combat.aftShield = BASELINE_SHIELD_LEVEL;
    for (const entity of this.twin.world.store.live) {
      if (!this.roles.has(entity.id)) {
        this.roles.set(entity.id, entity.role ?? "");
      }
    }
    const events = this.twin.step(parkingIntent(this.stepIndex));
    this.stepIndex += 1;
    if (this.twin.state.mode === "dead") throw new Error("the listener died");
    const tick = this.twin.state.tick;
    if (events.length > 0) {
      this.log.events.set(tick, events.map((event) => event.kind).join(","));
    }
    for (const event of events) {
      if (
        event.kind === "laserFired" &&
        !event.playerShot &&
        this.isPirate(event.shooter)
      ) {
        this.log.pirateShots += 1;
      } else if (
        event.kind === "shipHit" &&
        this.isPirate(event.source) &&
        this.roles.get(event.target) === "trader"
      ) {
        this.log.pirateHitsOnTraders += 1;
      }
    }
    if (this.stepIndex % SAMPLE_EVERY === 0 || this.done) {
      this.log.samples.set(
        tick,
        hashWorld(this.twin.state, this.twin.world, this.twin.combat),
      );
    }
  }

  private isPirate(id: number): boolean {
    return (this.roles.get(id) ?? "").startsWith("pirate");
  }
}

/** What one populated police-fight run records, compared across cadences. */
interface PoliceLog {
  /** `hashWorld` by tick, every `SAMPLE_EVERY` steps and at the end. */
  readonly samples: Map<number, string>;
  /** The kinds of each tick's events, by tick, for every tick with events. */
  readonly events: Map<number, string>;
  /** `laserFired` with `playerShot: false` from a police ship. */
  policeShots: number;
  /** The player's legal status at the end. */
  status: number;
}

/**
 * The populated police fight: the wanted player rests beside the space-lane
 * patrol and is restored before every step; no input.
 */
class PoliceScenario {
  readonly twin: AiWorldTwin = aiWorldTwin({ epoch: POLICE_EPOCH });
  readonly log: PoliceLog = {
    samples: new Map(),
    events: new Map(),
    policeShots: 0,
    status: 0,
  };
  stepIndex = 0;
  /** The scan class of every ship seen live, by id (ids are never reused). */
  private readonly classes = new Map<number, string>();

  constructor() {
    const world = this.twin.world;
    const leader = world.store.live.find(
      (ship) =>
        ship.scanClass === "CLASS_POLICE" &&
        ship.groupId === ship.id &&
        world.store.live.some(
          (other) => other.id !== ship.id && other.groupId === ship.id,
        ),
    );
    if (leader === undefined) throw new Error("no space-lane patrol");
    placePlayerNear(this.twin, leader.position, PATROL_METRES);
    this.twin.combat.standing.legalStatus = WANTED_STATUS;
  }

  get done(): boolean {
    return this.stepIndex >= POLICE_STEPS;
  }

  step(): void {
    // The undying listener (plan 23.1-18, R1-M2): a Node-only state write.
    this.twin.combat.energy = COBRA_MAX_ENERGY;
    this.twin.combat.fwdShield = BASELINE_SHIELD_LEVEL;
    this.twin.combat.aftShield = BASELINE_SHIELD_LEVEL;
    for (const entity of this.twin.world.store.live) {
      if (!this.classes.has(entity.id)) {
        this.classes.set(entity.id, entity.scanClass);
      }
    }
    const events = this.twin.step(ZERO_INTENT);
    this.stepIndex += 1;
    if (this.twin.state.mode === "dead") throw new Error("the listener died");
    const tick = this.twin.state.tick;
    if (events.length > 0) {
      this.log.events.set(tick, events.map((event) => event.kind).join(","));
    }
    for (const event of events) {
      if (
        event.kind === "laserFired" &&
        !event.playerShot &&
        this.classes.get(event.shooter) === "CLASS_POLICE"
      ) {
        this.log.policeShots += 1;
      }
    }
    if (this.stepIndex % SAMPLE_EVERY === 0 || this.done) {
      this.log.samples.set(
        tick,
        hashWorld(this.twin.state, this.twin.world, this.twin.combat),
      );
    }
    if (this.done) this.log.status = this.twin.combat.standing.legalStatus;
  }
}

/** What one staged-abandonment run records, compared across cadences. */
interface CapsuleLog {
  /** `hashWorld` by tick, every `SAMPLE_EVERY` steps and at the end. */
  readonly samples: Map<number, string>;
  /** The kinds of each tick's events, by tick, for every tick with events. */
  readonly events: Map<number, string>;
  /** Every live capsule at the end: its tree, and whether it chose a body. */
  capsules: { readonly tree: unknown; readonly hasDestination: boolean }[];
  /** The ship that was hit, at the end; undefined until then. */
  victim: Pick<Entity, "hulk" | "dead"> | undefined;
}

/** The staged abandonment: the fight set up before the first step, no input. */
class CapsuleScenario {
  readonly twin: AiWorldTwin = aiWorldTwin();
  readonly log: CapsuleLog = {
    samples: new Map(),
    events: new Map(),
    capsules: [],
    victim: undefined,
  };
  stepIndex = 0;
  private readonly victim: Entity;

  constructor() {
    this.victim = stageFightForHitAt(this.twin, ABANDON_TICK).victim;
  }

  get done(): boolean {
    return this.stepIndex >= ABANDONMENT_STEPS;
  }

  step(): void {
    const before = this.twin.state.tick;
    const events = this.twin.step();
    this.stepIndex += 1;
    const tick = this.twin.state.tick;
    // A dead player stops the clock, and the rest would compare nothing.
    if (tick !== before + 1) throw new Error("the world stopped");
    if (events.length > 0) {
      this.log.events.set(tick, events.map((event) => event.kind).join(","));
    }
    if (this.stepIndex % SAMPLE_EVERY === 0 || this.done) {
      this.log.samples.set(
        tick,
        hashWorld(this.twin.state, this.twin.world, this.twin.combat),
      );
    }
    if (this.done) {
      this.log.capsules = capsulesOf(this.twin).map((capsule) => ({
        tree: treeOf(capsule),
        hasDestination: hasDestination(capsule),
      }));
      const { hulk, dead } = this.victim;
      this.log.victim = { hulk, dead };
    }
  }
}

/** Whether the ship's AI has chosen a station or a planet to fly to. */
function hasDestination(ship: Entity): boolean {
  if (ship.ai === null) return false;
  const { params } = ship.ai;
  return readSlot(params, "stn") !== null || readSlot(params, "pln") !== null;
}

/** A tick-indexed scenario the cadence runner drives. */
interface Steppable<Log> {
  readonly done: boolean;
  readonly log: Log;
  step(): void;
}

/** Drive a fresh scenario with frames at `hz` through the fixed-step accumulator. */
function runAtCadence<Log>(hz: number, build: () => Steppable<Log>): Log {
  const scenario = build();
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
