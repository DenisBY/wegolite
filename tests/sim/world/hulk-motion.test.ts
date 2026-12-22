// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * How an abandoned hulk moves (plan 32-09, AI-10): Oolite's `abandonShip`
 * leaves it `BEHAVIOUR_IDLE` with `desired_speed` 0 and halves its thrust to
 * at most 5 (`ShipEntity.m:11597-11603`), so it keeps flying, takes its sticks
 * to 0 (`behaviour_idle:`, `:3708-3722`) and slows to a stop at
 * `SHIP_THRUST_FACTOR` (5) x that thrust, which also brakes its drift
 * (`applyThrust:`, `:5808-5843`). It releases its escorts
 * (`:11609-11632`) and runs no escort update afterwards.
 *
 * The cases run the whole step (`stepSim`, with the AI facts) in a bare world
 * far from the station; every expected number is derived from Oolite's rule here, not read
 * from a run.
 */

import { describe, expect, it } from "vitest";

import {
  createPriorityAi,
  createShuttleAi,
} from "../../../src/sim/ai/priority.js";
import { TEST_CAPSULE_CREWS } from "../../../src/sim/ai/test-spawn.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import type { StepOptions } from "../../../src/sim/flight/step.js";
import {
  add,
  dot,
  identity,
  length,
  rotate,
  scale,
  sub,
  vec,
} from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import { escortCoordinates } from "../../../src/sim/npc/escort.js";
import type { NpcFlightStats } from "../../../src/sim/npc/stats.js";
import { spawnCapsule } from "../../../src/sim/world/capsule.js";
import type { CapsuleModel } from "../../../src/sim/world/capsule.js";
import { ESCAPE_CAPSULE_KEY } from "../../../src/sim/world/capsule.js";
import type { CrewRecord } from "../../../src/sim/world/crew.js";
import type { Entity, SpawnInit } from "../../../src/sim/world/entity.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { realNpcFlightTable } from "../../helpers/npc-flight.js";
import {
  FAR,
  npcScoopOptions,
  playerInFlight,
  stepScene,
} from "../../helpers/scoop-scenario.js";

/** Oolite's `SHIP_THRUST_FACTOR` (`ShipEntity.h:46`). */
const THRUST_FACTOR = 5;

/** The fixed step: 120 ticks per second. */
const TICKS_PER_SECOND = 120;

/** A hulk's thrust: half the record's, at most 5 (`ShipEntity.m:11601-11603`). */
function hulkDeceleration(recordThrust: number): number {
  return Math.min(recordThrust * 0.5, 5) * THRUST_FACTOR;
}

/** The Viper's record thrust (`shipdata.plist`, compiled into `ships-npc.json`). */
const VIPER_THRUST = 32;

/** A made-up hull with a record thrust of 6, otherwise the Viper's. */
const LOW_THRUST_KEY = "test-hulk-thrust-6";

const VIPER_ROW = flightRow("viper");

const OPTIONS: StepOptions = {
  ...npcScoopOptions(),
  npcFlight: [
    ...realNpcFlightTable(),
    { ...VIPER_ROW, specKey: LOW_THRUST_KEY, thrust: 6 },
  ],
};

const CREW: CrewRecord = TEST_CAPSULE_CREWS[0] ?? fail("no test crew");

/** Out of the player's way. */
const PLACE = vec(0, 0, -20_000);

/** The compiled capsule's facts (`tests/contract/capsule-model.test.ts` pins them). */
const CAPSULE: CapsuleModel = {
  key: ESCAPE_CAPSULE_KEY,
  mass: 618.8812255859375,
  radius: 5.892836570739746,
  maxEnergy: 25,
  energyRechargeRate: 2,
  heatInsulation: 1,
  scanClass: "CLASS_CARGO",
  thrust: 5,
  maxSpeed: 50,
};

describe("a hulk's coast", () => {
  it("slows at 25 m/s² from 200 m/s along its nose and stops after 8 s, its roll and pitch going to 0", () => {
    // Arrange
    expect(VIPER_ROW.thrust).toBe(VIPER_THRUST);
    const deceleration = hulkDeceleration(VIPER_THRUST);
    const stopTick = Math.round((200 / deceleration) * TICKS_PER_SECOND);
    const scene = bareScene();
    const hulk = spawnHulk(scene.world, "viper", { speed: 200 });
    hulk.steer.flightRoll = 0.5;
    hulk.steer.flightPitch = -0.25;
    const start = hulk.position;

    // Act: each tick's move and the nose it ends with.
    const speeds: number[] = [];
    const offNose: number[] = [];
    let travelled = 0;
    for (let tick = 1; tick <= stopTick + 10; tick += 1) {
      const before = hulk.position;
      scene.step();
      speeds.push(hulk.speed);
      const moved = sub(hulk.position, before);
      const nose = rotate(hulk.orientation, vec(0, 0, -1));
      const along = dot(moved, nose);
      travelled += along;
      offNose.push(length(sub(moved, scale(nose, along))));
    }

    // Assert
    expect(deceleration).toBe(25);
    expect(stopTick).toBe(960);
    expect(speeds[0]).toBeCloseTo(200 - deceleration / TICKS_PER_SECOND, 6);
    expect(speeds[479]).toBeCloseTo(100, 6);
    expect(speeds[stopTick - 2]).toBeGreaterThan(0);
    expect(speeds[stopTick - 1]).toBe(0);
    // Half of 200 m/s over 8 s, within one tick's step.
    expect(travelled).toBeGreaterThan(800 - 2);
    expect(travelled).toBeLessThan(800 + 2);
    expect(Math.max(...offNose)).toBeLessThan(1e-6);
    expect(length(sub(hulk.position, start))).toBeGreaterThan(800 - 10);
    expect([hulk.steer.flightRoll, hulk.steer.flightPitch]).toEqual([0, 0]);
  });

  it("slows at 15 m/s² when its record's thrust is 6", () => {
    // Arrange
    const deceleration = hulkDeceleration(6);
    const scene = bareScene();
    const hulk = spawnHulk(scene.world, LOW_THRUST_KEY, { speed: 200 });

    // Act
    for (let tick = 0; tick < TICKS_PER_SECOND; tick += 1) scene.step();

    // Assert
    expect(deceleration).toBe(15);
    expect(hulk.speed).toBeCloseTo(200 - deceleration, 6);
  });

  it("brakes its drift at 25 m/s², not at the record's 160 m/s²", () => {
    // Arrange: at rest, pushed at 100 m/s.
    const scene = bareScene();
    const hulk = spawnHulk(scene.world, "viper", {
      speed: 0,
      velocity: vec(100, 0, 0),
    });

    // Act
    for (let tick = 0; tick < TICKS_PER_SECOND; tick += 1) scene.step();

    // Assert
    expect(hulk.velocity.x).toBeCloseTo(
      100 - hulkDeceleration(VIPER_THRUST),
      3,
    );
  });

  it("draws nothing from its streams while it coasts", () => {
    // Arrange
    const scene = bareScene();
    const hulk = spawnHulk(scene.world, "viper", { speed: 200 });
    const streams = { ...hulk.rng };

    // Act
    for (let tick = 0; tick < 2 * TICKS_PER_SECOND; tick += 1) scene.step();

    // Assert
    expect(hulk.speed).toBeLessThan(200);
    expect({ ...hulk.rng }).toEqual(streams);
  });

  it("leaves an inert ship that is no hulk where it is", () => {
    // Arrange
    const scene = bareScene();
    const inert = spawnShip(scene.world, "viper", vec(0, 0, 0), {
      speed: 50,
      ai: null,
    });
    const start = inert.position;

    // Act
    for (let tick = 0; tick < TICKS_PER_SECOND; tick += 1) scene.step();

    // Assert
    expect(inert.position).toEqual(start);
  });
});

describe("a hulk and the ships that name it as owner", () => {
  it("never writes the formation point of a ship that still names it as owner", () => {
    // Arrange: the follower first, so its id is lower and the hulk's turn is
    // the tick's last write of its destination; the hulk at rest, so the
    // formation point stays where it was staged.
    const scene = bareScene();
    const follower = spawnShip(scene.world, "cobra3-trader", vec(600, 0, 0), {
      role: "trader",
      ai: createPriorityAi("trader", scene.player.tick),
    });
    const hulk = spawnHulk(scene.world, "viper", { speed: 0 });
    follower.ownerId = hulk.id;
    const position = hulk.position;
    const orientation = hulk.orientation;

    // Act / Assert
    for (let tick = 0; tick < 120; tick += 1) {
      scene.step();
      expect(hulk.position).toEqual(position);
      expect(hulk.orientation).toEqual(orientation);
      expect(follower.nav.destination).not.toEqual(
        escortCoordinates(hulk, hulk.radius, follower.steer.escortSlot),
      );
    }
    expect(follower.ownerId).toBe(hulk.id);
  });

  it("never sends the escape capsule it owns to its formation point", () => {
    // Arrange
    const scene = bareScene();
    const hulk = spawnHulk(scene.world, "viper", { speed: 0 });
    const capsuleId = spawnCapsule(scene.world, CAPSULE, {
      position: add(hulk.position, vec(0, 0, 200)),
      orientation: identity(),
      velocity: vec(0, 0, 0),
      tick: scene.player.tick,
      crew: CREW,
      ownerId: hulk.id,
      temperature: 0,
      ai: createShuttleAi(scene.player.tick),
    });
    const capsule = scene.world.store.get(capsuleId);
    if (capsule === undefined) throw new Error("the capsule was refused");

    // Act / Assert
    for (let tick = 0; tick < 120; tick += 1) {
      scene.step();
      expect(capsule.nav.destination).not.toEqual(
        escortCoordinates(hulk, hulk.radius, capsule.steer.escortSlot),
      );
    }
  });
});

// Helpers

function fail(message: string): never {
  throw new Error(message);
}

function flightRow(specKey: string): NpcFlightStats {
  const row = realNpcFlightTable().find((entry) => entry.specKey === specKey);
  if (row === undefined) throw new Error(`no flight row for ${specKey}`);
  return row;
}

/** A world with nothing in it and the player in flight far from the station. */
function bareScene(): {
  world: World;
  player: ReturnType<typeof playerInFlight>;
  step: () => void;
} {
  const world = createWorld(32_09);
  const player = playerInFlight();
  const combat = createPlayerCombatState();
  return {
    world,
    player,
    step: () => {
      stepScene(player, world, combat, OPTIONS);
    },
  };
}

/** A ship of `specKey` at `offset` from the scene's place, nose to -z. */
function spawnShip(
  world: World,
  specKey: string,
  offset: Vec3,
  extra: Partial<SpawnInit>,
): Entity {
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey,
      scanClass: "CLASS_NEUTRAL",
      position: add(FAR, add(PLACE, offset)),
      orientation: identity(),
      radius: 30,
      maxEnergy: 200,
      ...extra,
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

/**
 * A hulk as `abandonShip` leaves one (`ShipEntity.m:11597-11603`): no AI,
 * IDLE, `CLASS_CARGO`, desired speed 0, its pilot's accuracy already drawn
 * (a ship that flew before it abandoned has drawn it).
 */
function spawnHulk(
  world: World,
  specKey: string,
  extra: Partial<SpawnInit>,
): Entity {
  const hulk = spawnShip(world, specKey, vec(0, 0, 0), {
    scanClass: "CLASS_CARGO",
    hulk: true,
    escapePodsLaunched: 1,
    ai: null,
    ...extra,
  });
  hulk.nav.behaviour = "IDLE";
  hulk.nav.desiredSpeed = 0;
  hulk.steer.accuracy = 0;
  return hulk;
}
