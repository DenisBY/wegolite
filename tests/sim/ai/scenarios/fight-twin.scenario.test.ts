// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * A short populated fight with pirates firing, deterministic across runs and
 * frame cadences (Phase 23.1, plan 23.1-18, R1-M2, R1-L6, R3-X2, R4-M4), and
 * the fire stand-in it flies with.
 *
 * This file is the home of the 30/60/144 Hz cadence check of the populated
 * soak todo (`2026-12-02-ai-on-populated-soak.md`): the hour-long soak
 * (`tests/measure/soak.measure.ts`) runs at one cadence, and this twin carries
 * the cadence check instead (R1-L6).
 *
 * The world is the Node twin of a `?test=1&ai=1` session in Riedquat
 * (`g0-s46`, an anarchy) at lifecycle epoch 1 (`tests/helpers/ai-world.ts`),
 * built with the fire stand-in (`aiWorldTwin({ fire: true })`): every priority
 * ship carries the priority `fire` param, written at the world build and after
 * every step for a ship that does not carry it yet, so the pirates' attack
 * behaviours request shots through the real fire gate. The rule is A3: the
 * param goes on every priority ship, armed or not, because the fire oracle's
 * unarmed gate case (`gate-unarmed-positive-energy-takes-the-draw-and-never-
 * fires`, `tests/oracles/npc/fire/fixtures/gate.json`) shows Oolite takes the
 * gate's draw for an unarmed ship with energy and a target in aim.
 *
 * The player is the undying listener: it carries 20 t of food (a pirate
 * victim, `oolite-priorityai.js:2295-2304`), parks beside the station, and at
 * the scripted step `PLACE_STEP` rests `LISTENER_METRES` from the lowest-id
 * pirate group leader; before every step its energy and both shields are
 * restored to full through `twin.combat`. That restore is a Node-only state
 * write the browser cannot repeat, so this twin pins no hash literal (R2-H1):
 * the runs are compared with each other only.
 *
 * Non-vacuity (R3-X2, R4-M4): the twinned window must log at least one
 * `laserFired` with `playerShot: false` whose shooter is a pirate-role ship
 * and at least one `shipHit` whose source is an NPC ship (not the player), so
 * the twin covers the fire request and the damage it resolves. Police may
 * fire too, so the fire half counts pirate-role shooters only. The same
 * check, on the same twin with every pirate-role ship removed before the
 * first step and the listener placed at the main case's recorded
 * `LISTENER_POINT`, must fail with no pirate-role shot.
 *
 * The window was measured once (scratch run, plan 23.1-18): after the
 * placement at tick 1892, the first pirate-role shot came at tick 2585 and
 * the first NPC-sourced hit, a pirate on the listener, at tick 2705, 813 steps
 * after the placement. `WINDOW_STEPS` is fixed from it.
 */

import { describe, expect, it } from "vitest";

import { createPriorityAi } from "../../../../src/sim/ai/priority.js";
import {
  BASELINE_SHIELD_LEVEL,
  COBRA_MAX_ENERGY,
} from "../../../../src/sim/combat/constants.js";
import type { SimEvent } from "../../../../src/sim/events.js";
import { clampFrameDelta } from "../../../../src/sim/loop.js";
import { identity, vec } from "../../../../src/sim/math.js";
import type { Vec3 } from "../../../../src/sim/math.js";
import { DT, MAX_STEPS_PER_FRAME } from "../../../../src/sim/time.js";
import { FIRST_DYNAMIC_ID } from "../../../../src/sim/world/ids.js";
import type { EntityId } from "../../../../src/sim/world/ids.js";
import { hashWorld } from "../../../../src/sim/world/serialize.js";
import { killEntity, spawnEntity } from "../../../../src/sim/world/world.js";
import type { World } from "../../../../src/sim/world/world.js";
import {
  PARK_TICKS,
  aiWorldTwin,
  parkingIntent,
  placePlayerNear,
} from "../../../helpers/ai-world.js";
import type { AiWorldTwin } from "../../../helpers/ai-world.js";

/** Riedquat, an anarchy with pirate packs at epoch 1. */
const RIEDQUAT = "g0-s46";
const EPOCH = 1;

/** Where the listener rests from the pirate leader, inside scanner range. */
const LISTENER_METRES = 8_000;

/** The scripted step on which the listener is placed: right after parking. */
const PLACE_STEP = PARK_TICKS;

/**
 * Steps flown after the placement. The first NPC-sourced hit was measured
 * 813 steps after it; 1200 (ten simulated seconds) holds it with margin.
 */
const WINDOW_STEPS = 1_200;

/** Every scripted step of the fight. */
const TOTAL_STEPS = PLACE_STEP + WINDOW_STEPS;

/**
 * The listener's position right after the main case's placement (recorded
 * once from that case, which asserts it still holds): where the pirate-free
 * case puts its listener, since with every pirate removed there is no leader
 * to place it near (R4-M4).
 */
const LISTENER_POINT: Vec3 = vec(
  11719.65303099198,
  30749.533965633236,
  -280449.95349944505,
);

/** Sample the world hash every this many steps, besides the last. */
const SAMPLE_EVERY = 60;

/** A run steps the populated world about three thousand times. */
const TIMEOUT_MS = 240_000;

describe("the fire stand-in of the test worlds (A3, R1-M2)", () => {
  it("should give every priority ship the fire param from the world build, and none without the option", () => {
    // Arrange, Act
    const armed = aiWorldTwin({ fire: true });
    const plain = aiWorldTwin();

    // Assert
    const priority = priorityShips(armed.world);
    expect(priority.length).toBeGreaterThan(0);
    for (const ship of priority) expect(ship.ai?.params["fire"]).toBe(true);
    expect(priorityShips(plain.world).length).toBeGreaterThan(0);
    for (const ship of priorityShips(plain.world)) {
      expect(ship.ai?.params["fire"]).toBeUndefined();
    }
  });

  it("should give a priority ship that appears later the fire param from its next step", () => {
    // Arrange
    const twin = aiWorldTwin({ fire: true });
    const result = spawnEntity(
      twin.world,
      {
        kind: "ship",
        specKey: "cobra3-trader",
        scanClass: "CLASS_NEUTRAL",
        position: vec(0, 60_000, 0),
        orientation: identity(),
        radius: 72.69734954833984,
        speed: 0,
        ai: createPriorityAi("trader", twin.state.tick),
      },
      twin.state.tick,
    );
    if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
    const late = result.entity;
    const before = late.ai?.params["fire"];

    // Act
    twin.step();

    // Assert
    expect(before).toBeUndefined();
    expect(late.ai?.params["fire"]).toBe(true);
  });
});

describe("a short populated fight with pirates firing (R3-X2, R4-M4)", () => {
  it(
    "should fire and hit inside the window, and hash and log the same over two runs and at 30, 60 and 144 Hz",
    () => {
      // Act
      const first = runAtCadence(60);
      const second = runAtCadence(60);
      const at30 = runAtCadence(30);
      const at144 = runAtCadence(144);

      // Assert: the listener sat where the pirate-free case puts it, and the
      // fight was a fight on every cadence.
      expect(first.listener).toEqual(LISTENER_POINT);
      for (const log of [first, second, at30, at144]) {
        expect(log.evidence.pirateShots).toBeGreaterThan(0);
        expect(log.evidence.npcHits).toBeGreaterThan(0);
        expect(isFight(log.evidence)).toBe(true);
      }
      expect(first.samples.size).toBeGreaterThan(TOTAL_STEPS / SAMPLE_EVERY);
      expect([...second.samples]).toEqual([...first.samples]);
      expect([...second.events]).toEqual([...first.events]);
      expect([...at30.samples]).toEqual([...first.samples]);
      expect([...at144.samples]).toEqual([...first.samples]);
      expect([...at30.events]).toEqual([...first.events]);
      expect([...at144.events]).toEqual([...first.events]);
    },
    TIMEOUT_MS,
  );

  it(
    "should fail the non-vacuity check with every pirate removed before the first step: no pirate-role shot",
    () => {
      // Arrange: every pirate-role ship removed as the world begins; the
      // listener goes to the main case's recorded point (no leader lookup).
      const scenario = new Scenario({
        arrange: removePirates,
        listenerAt: () => LISTENER_POINT,
      });

      // Act
      while (!scenario.done) scenario.step();

      // Assert
      expect(scenario.removed).toBeGreaterThan(0);
      expect(scenario.log.evidence.pirateShots).toBe(0);
      expect(isFight(scenario.log.evidence)).toBe(false);
    },
    TIMEOUT_MS,
  );
});

// Helpers

/** What a fight logged in its window. */
interface FightEvidence {
  /** `laserFired` with `playerShot: false` from a pirate-role ship. */
  pirateShots: number;
  /** `shipHit` whose source is an NPC ship, not the player. */
  npcHits: number;
}

/** The non-vacuity check: a pirate-role shot and an NPC-sourced hit. */
function isFight(evidence: FightEvidence): boolean {
  return evidence.pirateShots > 0 && evidence.npcHits > 0;
}

/** What one run records, compared across runs and cadences. */
interface FightLog {
  /** `hashWorld` by tick, every `SAMPLE_EVERY` steps and at the end. */
  readonly samples: Map<number, string>;
  /** The kinds of each tick's events, by tick, for every tick with events. */
  readonly events: Map<number, string>;
  readonly evidence: FightEvidence;
  /** The listener's position right after the placement. */
  listener: Vec3 | undefined;
}

interface ScenarioOptions {
  /** Arranges the freshly populated world before its first step. */
  readonly arrange?: (world: World) => number;
  /** Where the listener goes at `PLACE_STEP`; near the pirate leader by default. */
  readonly listenerAt?: (twin: AiWorldTwin) => Vec3;
}

/** The step-indexed fight: park, place the listener, fly the window. */
class Scenario {
  readonly twin: AiWorldTwin;
  readonly log: FightLog = {
    samples: new Map(),
    events: new Map(),
    evidence: { pirateShots: 0, npcHits: 0 },
    listener: undefined,
  };
  /** Ships removed by the arrangement. */
  removed = 0;
  stepIndex = 0;
  /** The role of every ship seen live, by id (ids are never reused). */
  private readonly roles = new Map<EntityId, string>();
  private readonly listenerAt: (twin: AiWorldTwin) => Vec3;

  constructor(options: ScenarioOptions = {}) {
    const arrange = options.arrange;
    this.twin = aiWorldTwin({
      systemId: RIEDQUAT,
      epoch: EPOCH,
      playerCargo: { food: 20 },
      fire: true,
      ...(arrange === undefined
        ? {}
        : {
            arrange: (world: World) => {
              this.removed = arrange(world);
            },
          }),
    });
    this.listenerAt =
      options.listenerAt ?? ((twin) => lowestPirateLeaderPosition(twin.world));
  }

  get done(): boolean {
    return this.stepIndex >= TOTAL_STEPS;
  }

  step(): void {
    if (this.stepIndex === PLACE_STEP) {
      placePlayerNear(this.twin, this.listenerAt(this.twin), 0);
      this.log.listener = { ...this.twin.state.position };
    }
    this.twin.combat.energy = COBRA_MAX_ENERGY;
    this.twin.combat.fwdShield = BASELINE_SHIELD_LEVEL;
    this.twin.combat.aftShield = BASELINE_SHIELD_LEVEL;
    for (const entity of this.twin.world.store.live) {
      if (!this.roles.has(entity.id))
        this.roles.set(entity.id, entity.role ?? "");
    }
    const events = this.twin.step(parkingIntent(this.stepIndex));
    this.stepIndex += 1;
    if (this.twin.state.mode === "dead") throw new Error("the listener died");
    const tick = this.twin.state.tick;
    if (events.length > 0) {
      this.log.events.set(tick, events.map((event) => event.kind).join(","));
    }
    if (this.stepIndex > PLACE_STEP) this.collect(events);
    if (this.stepIndex % SAMPLE_EVERY === 0 || this.done) {
      this.log.samples.set(
        tick,
        hashWorld(this.twin.state, this.twin.world, this.twin.combat),
      );
    }
  }

  /** Count the window's evidence. */
  private collect(events: readonly SimEvent[]): void {
    for (const event of events) {
      if (
        event.kind === "laserFired" &&
        !event.playerShot &&
        (this.roles.get(event.shooter) ?? "").startsWith("pirate")
      ) {
        this.log.evidence.pirateShots += 1;
      } else if (
        event.kind === "shipHit" &&
        event.source >= FIRST_DYNAMIC_ID &&
        this.roles.has(event.source)
      ) {
        this.log.evidence.npcHits += 1;
      }
    }
  }
}

/**
 * The listener's spot: `LISTENER_METRES` from the lowest-id live ship that
 * leads a group and has a pirate role.
 */
function lowestPirateLeaderPosition(world: World): Vec3 {
  const leaders = world.groups
    .map((group) => world.store.get(group.leader))
    .filter(
      (ship) =>
        ship !== undefined &&
        !ship.dead &&
        (ship.role ?? "").startsWith("pirate"),
    )
    .sort((a, b) => (a?.id ?? 0) - (b?.id ?? 0));
  const leader = leaders[0];
  if (leader === undefined) throw new Error("the world holds no pirate leader");
  return vec(
    leader.position.x + LISTENER_METRES,
    leader.position.y,
    leader.position.z,
  );
}

/** Remove every pirate-role ship; returns how many. */
function removePirates(world: World): number {
  const pirates = world.store.live.filter((ship) =>
    (ship.role ?? "").startsWith("pirate"),
  );
  for (const ship of pirates) killEntity(world, ship.id);
  return pirates.length;
}

/** The live ships flying the priority AI. */
function priorityShips(world: World) {
  return world.store.live.filter(
    (ship) => !ship.dead && ship.ai?.aiKey === "priority",
  );
}

/** Drive the fight with frames at `hz` through the fixed-step accumulator. */
function runAtCadence(hz: number): FightLog {
  const scenario = new Scenario();
  let accumulator = 0;
  for (let frame = 0; !scenario.done; frame += 1) {
    if (frame > 100_000)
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
