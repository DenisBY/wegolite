// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The capsule launch every caller shares (plan 32-07, AI-17): `launchCapsule`,
 * the crew branch of Oolite's `dumpItem:` (`ShipEntity.m:10906-10988`, pin
 * 7437f22) with `launchPodWithCrew:`'s owner, cargo and AI (`:2062-2066`).
 *
 * The expected eject point is worked out by hand from the Cobra's numbers in
 * `shipdata.plist` and its model's bounding box, as a literal.
 */

import { describe, expect, it } from "vitest";

import { createShuttleAi } from "../../../src/sim/ai/priority.js";
import {
  add,
  identity,
  length,
  normalizeVec,
  quat,
  rotate,
  scale,
  sub,
  vec,
} from "../../../src/sim/math.js";
import type { Quat, Vec3 } from "../../../src/sim/math.js";
import { createRngState, rngNext } from "../../../src/sim/rng.js";
import type { RngState } from "../../../src/sim/rng.js";
import { ESCAPE_CAPSULE_KEY } from "../../../src/sim/world/capsule.js";
import type { CapsuleModel } from "../../../src/sim/world/capsule.js";
import type { CrewRecord } from "../../../src/sim/world/crew.js";
import { DEBRIS_ENTITY_LIMIT } from "../../../src/sim/world/debris.js";
import { launchCapsule } from "../../../src/sim/world/eject.js";
import type { EjectSource } from "../../../src/sim/world/eject.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import { NO_ENTITY } from "../../../src/sim/world/ids.js";
import { hashWorld } from "../../../src/sim/world/serialize.js";
import {
  createWorld,
  liveEntityCount,
  spawnEntity,
} from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { playerInFlight } from "../../helpers/scoop-scenario.js";

describe("launchCapsule", () => {
  it("should start the capsule at the eject point pushed clear of the ship's box by the capsule's radius", () => {
    // Arrange
    const world = createWorld(32);
    const cobra = spawnCobra(world);

    // Act
    const capsule = launch(world, cobra);

    // Assert: aft_eject_position "0.0 -13.25 -23.8" lies inside the Cobra's box
    // grown by the capsule's radius of 5.8928 m, and three steps of that
    // radius along its direction (0, -0.48642, 0.87372) are the first to leave
    // it below, at y = -13.25 - 3 x 2.86641 and z = 23.8 + 3 x 5.14871.
    expectClose(
      sub(capsule.position, cobra.position),
      vec(0, -21.8492, 39.2461),
    );
  });

  it("should leave at 100 m/s along its start on top of the ship's forward speed", () => {
    // Arrange
    const world = createWorld(32);
    const cobra = spawnCobra(world, { speed: 30 });

    // Act
    const capsule = launch(world, cobra);

    // Assert: each axis is jittered by at most 1 m/s.
    const start = normalizeVec(sub(capsule.position, cobra.position));
    const unjittered = add(vec(0, 0, -30), scale(start, 100));
    const jitter = sub(capsule.velocity, unjittered);
    for (const axis of ["x", "y", "z"] as const) {
      expect(Math.abs(jitter[axis]), axis).toBeLessThanOrEqual(1);
    }
    expect(length(jitter)).toBeGreaterThan(0);
  });

  it("should take its six jitter draws from the caller's stream and move no stored stream", () => {
    // Arrange
    const world = createWorld(32);
    const cobra = spawnCobra(world);
    const worldStream = world.rng.s;
    const shipStreams = { ...cobra.rng };
    const stream = createRngState(7);
    const sixOn = createRngState(7);
    for (let i = 0; i < 6; i += 1) rngNext(sixOn);

    // Act
    launch(world, cobra, { stream });

    // Assert
    expect(stream).toEqual(sixOn);
    expect(world.rng.s).toBe(worldStream);
    expect(cobra.rng).toEqual(shipStreams);
  });

  it("should point the capsule's nose along its start, away from the ship", () => {
    // Arrange: a ship turned off every axis, so the start is oblique.
    const world = createWorld(32);
    const cobra = spawnCobra(world, { orientation: OBLIQUE });

    // Act
    const capsule = launch(world, cobra);

    // Assert
    const start = normalizeVec(sub(capsule.position, cobra.position));
    const nose = rotate(capsule.orientation, LOCAL_FORWARD);
    for (const axis of ["x", "y", "z"] as const) {
      expect(nose[axis], axis).toBeCloseTo(start[axis], 9);
    }
  });

  it("should turn a capsule thrown straight back half a turn about its X axis (OOQuaternion.m:224-226)", () => {
    // Arrange: an eject point on the ship's axis, so the start is straight
    // back, antiparallel to the nose.
    const world = createWorld(32);
    const cobra = spawnCobra(world);
    const straightBack: EjectSource = { ...SOURCE, position: vec(0, 0, 50) };

    // Act
    const capsule = launch(world, cobra, { source: straightBack });

    // Assert: the nose points back and the capsule is upside down.
    expect(capsule.orientation).toEqual(quat(0, 1, 0, 0));
    expectClose(rotate(capsule.orientation, LOCAL_FORWARD), vec(0, 0, 1));
    expectClose(rotate(capsule.orientation, vec(0, 1, 0)), vec(0, -1, 0));
  });

  it("should carry the caller's crew, AI and owner, one unit of slaves, and no heat", () => {
    // Arrange
    const world = createWorld(32);
    const cobra = spawnCobra(world);

    // Act
    const capsule = launch(world, cobra);

    // Assert
    expect(capsule).toMatchObject({
      kind: "ship",
      specKey: ESCAPE_CAPSULE_KEY,
      crew: CREW,
      ai: createShuttleAi(TICK + 1),
      ownerId: cobra.id,
      podCommodity: "slaves",
      podAmount: 1,
      temperature: 0,
      spawnTick: TICK,
    });
  });

  it("should give a relaunched capsule no owner and no AI when the caller passes none", () => {
    // Arrange
    const world = createWorld(32);
    const cobra = spawnCobra(world);

    // Act
    const capsule = launch(world, cobra, { ai: null, owner: NO_ENTITY });

    // Assert
    expect(capsule).toMatchObject({ ai: null, ownerId: NO_ENTITY });
  });

  it("should push the ship back with the momentum of the capsule (ShipEntity.m:10955)", () => {
    // Arrange
    const world = createWorld(32);
    const cobra = spawnCobra(world, { speed: 30 });

    // Act
    const capsule = launch(world, cobra);

    // Assert: the capsule's own 100 m/s, without the ship's forward speed.
    const thrown = sub(capsule.velocity, vec(0, 0, -30));
    expectClose(cobra.velocity, scale(thrown, -MODEL.mass / SOURCE.mass));
    expect(cobra.velocity).not.toEqual(vec(0, 0, 0));
  });

  it("should push the player's drift back when the player launches it", () => {
    // Arrange
    const world = createWorld(32);
    const flight = playerInFlight();

    // Act
    const capsule = launchCapsule(
      world,
      { kind: "player", flight },
      SOURCE,
      CREW,
      MODEL,
      TICK,
      createRngState(7),
      null,
      NO_ENTITY,
    );

    // Assert
    expect(capsule?.specKey).toBe(ESCAPE_CAPSULE_KEY);
    expect(flight.drift).not.toEqual(vec(0, 0, 0));
  });

  it("should queue no pod event and tell no ship (dumpItem: has neither)", () => {
    // Arrange
    const world = createWorld(32);
    const cobra = spawnCobra(world);

    // Act
    launch(world, cobra);

    // Assert
    expect(world.podEjections).toEqual([]);
    expect(world.aiQueue).toEqual([]);
  });

  it("should launch the same capsule from the same stream state", () => {
    // Arrange
    const first = createWorld(32);
    const second = createWorld(32);

    // Act
    launch(first, spawnCobra(first), { stream: createRngState(99) });
    launch(second, spawnCobra(second), { stream: createRngState(99) });

    // Assert
    const flight = playerInFlight();
    expect(hashWorld(flight, first)).toBe(hashWorld(flight, second));
  });

  it("should refuse in a world too full for another piece, drawing and changing nothing", () => {
    // Arrange
    const world = createWorld(32);
    const cobra = spawnCobra(world);
    fillToDebrisLimit(world);
    const flight = playerInFlight();
    const before = hashWorld(flight, world);
    const stream = createRngState(7);

    // Act
    const capsule = launchCapsule(
      world,
      { kind: "npc", entity: cobra },
      SOURCE,
      CREW,
      MODEL,
      TICK,
      stream,
      createShuttleAi(TICK + 1),
      cobra.id,
    );

    // Assert
    expect(capsule).toBeUndefined();
    expect(stream).toEqual(createRngState(7));
    expect(hashWorld(flight, world)).toBe(before);
  });
});

// Helpers

/** Local forward: a ship's nose points along -Z. */
const LOCAL_FORWARD = vec(0, 0, -1);

const TICK = 500;

/** A unit quaternion off every axis. */
const OBLIQUE: Quat = quat(0.5, 0.5, -0.5, 0.5);

/** The compiled capsule's facts (`tests/contract/capsule-model.test.ts` pins them). */
const MODEL: CapsuleModel = {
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

/**
 * The Cobra Mk III's eject point, box (`oolite_cobra3.dat`) and mass in
 * Wegolite's axes, z negated from Oolite's.
 */
const SOURCE: EjectSource = {
  position: vec(0, -13.25, 23.8),
  box: {
    min: vec(-65, -13.9688, -43.4655),
    max: vec(65, 20.9961, 37.9071),
  },
  model: MODEL,
  mass: 214_737.6875,
};

const CREW: CrewRecord = {
  seed: [1, 2, 3, 4, 5, 6],
  originSystem: 7,
  legalStatus: 12,
  insuranceCredits: 250,
};

/** A Cobra Mk III far from everything, nose to -Z unless turned. */
function spawnCobra(
  world: World,
  extra: { speed?: number; orientation?: Quat } = {},
): Entity {
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey: "cobra3-trader",
      scanClass: "CLASS_NEUTRAL",
      position: vec(1e7, 0, -5_000),
      orientation: extra.orientation ?? identity(),
      radius: 72,
      speed: extra.speed ?? 0,
      maxEnergy: 256,
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

/** One launch out of `cobra` that must succeed. */
function launch(
  world: World,
  cobra: Entity,
  extra: {
    source?: EjectSource;
    stream?: RngState;
    ai?: null;
    owner?: number;
  } = {},
): Entity {
  const capsule = launchCapsule(
    world,
    { kind: "npc", entity: cobra },
    extra.source ?? SOURCE,
    CREW,
    MODEL,
    TICK,
    extra.stream ?? createRngState(7),
    extra.ai === null ? null : createShuttleAi(TICK + 1),
    extra.owner ?? cobra.id,
  );
  if (capsule === undefined) throw new Error("no capsule was launched");
  return capsule;
}

/** Fill the world with inert pieces until the debris gate refuses the next. */
function fillToDebrisLimit(world: World): void {
  for (let i = 0; liveEntityCount(world) < DEBRIS_ENTITY_LIMIT; i += 1) {
    const result = spawnEntity(
      world,
      {
        kind: "cargo",
        specKey: "filler",
        scanClass: "CLASS_CARGO",
        position: vec(-1e6, 1000 * (i + 1), 0),
        orientation: identity(),
        radius: 1,
        ai: null,
      },
      0,
    );
    if (!result.ok) throw new Error(`filler refused: ${result.reason}`);
  }
}

function expectClose(actual: Vec3, expected: Vec3): void {
  for (const axis of ["x", "y", "z"] as const) {
    expect(actual[axis], axis).toBeCloseTo(expected[axis], 3);
  }
}
