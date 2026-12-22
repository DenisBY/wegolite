// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The player jettisons a scooped escape capsule (D-10, plan 32-11): Oolite's
 * `dumpCargoItem:` throws the capsule entity out through `dumpItem:`'s crew
 * branch (`ShipEntity.m:10885-10988`, pin 7437f22): the nose along the eject
 * normal instead of a tumble (`:10958-10961`), the suspended AI left for a
 * fresh one and the capsule its own owner (`:10977-10983`), then the
 * `cargoDumpedNearby` broadcast every dump sends (`:10891-10900`). Wegolite
 * keeps the crew on the hold entry, so the jettison rebuilds the capsule ship.
 */

import { describe, expect, it } from "vitest";

import {
  createPriorityAi,
  createShuttleAi,
} from "../../../src/sim/ai/priority.js";
import { PLAYER_MASS_KG } from "../../../src/sim/combat/constants.js";
import { stepPlayerJettison } from "../../../src/sim/combat/jettison.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import type { HoldPod } from "../../../src/sim/economy/cargo.js";
import type { SimEvent } from "../../../src/sim/events.js";
import type { StepOptions } from "../../../src/sim/flight/step.js";
import {
  add,
  identity,
  normalizeVec,
  rotate,
  scale,
  sub,
  vec,
} from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import {
  createRngState,
  forkSeed,
  mix32,
  rngNext,
} from "../../../src/sim/rng.js";
import type { RngState } from "../../../src/sim/rng.js";
import { ESCAPE_CAPSULE_KEY } from "../../../src/sim/world/capsule.js";
import type { CapsuleModel } from "../../../src/sim/world/capsule.js";
import type { CrewRecord } from "../../../src/sim/world/crew.js";
import { PLAYER_AFT_EJECT_POSITION } from "../../../src/sim/world/eject.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import { NO_ENTITY, PLAYER_ID } from "../../../src/sim/world/ids.js";
import { randomQuaternion } from "../../../src/sim/world/placement.js";
import { hashWorld } from "../../../src/sim/world/serialize.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import {
  JETTISON,
  ejected,
  jettisonOptions,
  stepJettison,
} from "../../helpers/jettison-scenario.js";
import type { JettisonScene } from "../../helpers/jettison-scenario.js";
import { laveFixture } from "../../helpers/lave.js";
import {
  FAR,
  playerInFlight,
  spawnPiece,
} from "../../helpers/scoop-scenario.js";

describe("the player's jettison of a scooped escape capsule through stepSim", () => {
  it("should launch it again as an escape capsule with a copy of its crew, a fresh shuttle AI and no owner", () => {
    // Arrange
    const scene = flying([CAPSULE_ENTRY, FOOD]);
    const entry = scene.combat.hold[0];

    // Act
    const events = stepJettison(scene, JETTISON);

    // Assert
    const capsule = onlyEntity(scene.world);
    expect(capsule).toMatchObject({
      kind: "ship",
      specKey: ESCAPE_CAPSULE_KEY,
      scanClass: "CLASS_CARGO",
      crew: CREW,
      ownerId: NO_ENTITY,
      podCommodity: "slaves",
      podAmount: 1,
      ai: createShuttleAi(scene.player.tick + 1),
    });
    expect(capsule.crew).not.toBe(entry?.crew);
    expect(ejected(events)).toEqual([
      {
        kind: "podEjected",
        pod: capsule.id,
        owner: PLAYER_ID,
        commodity: "slaves",
      },
    ]);
    expect(scene.combat.hold).toEqual([FOOD]);
  });
});

describe("the throw of a scooped escape capsule (ShipEntity.m:10941-10961)", () => {
  it("should leave at 100 m/s along the eject normal, jittered by the eject fork, on top of the ship's speed", () => {
    // Arrange
    const scene = flying([CAPSULE_ENTRY], withCapsule(), 120);

    // Act
    request(scene);

    // Assert: the push out of the box runs along the eject point's own
    // direction, so the normal is that direction, turned by the ship (identity).
    const capsule = onlyEntity(scene.world);
    const expected = add(
      vec(0, 0, -120),
      scale(add(EJECT_NORMAL, jitterOf(scene)), 100),
    );
    expectClose(capsule.velocity, expected);
    const start = normalizeVec(sub(capsule.position, scene.player.position));
    expectClose(start, EJECT_NORMAL);
  });

  it("should point its nose along the eject normal instead of tumbling", () => {
    const scene = flying([CAPSULE_ENTRY], withCapsule());

    request(scene);

    const capsule = onlyEntity(scene.world);
    expectClose(rotate(capsule.orientation, LOCAL_FORWARD), EJECT_NORMAL);
  });

  it("should push the player back by the capsule's momentum", () => {
    const scene = flying([CAPSULE_ENTRY], withCapsule());
    const before = scene.player.drift;

    request(scene);

    const direction = add(EJECT_NORMAL, jitterOf(scene));
    expectClose(
      sub(scene.player.drift, before),
      scale(direction, (-100 * MODEL.mass) / PLAYER_MASS_KG),
    );
  });

  it("should tell a pirate in scan that the player dumped the capsule", () => {
    const scene = flying([CAPSULE_ENTRY], withCapsule());
    const pirate = spawnPirate(scene.world);

    request(scene);

    const capsule = scene.world.store.live.find(
      (entity) => entity.specKey === ESCAPE_CAPSULE_KEY,
    );
    expect(capsule).toBeDefined();
    expect(scene.world.aiQueue).toEqual([
      {
        to: pirate.id,
        name: "cargoDumpedNearby",
        a: capsule?.id,
        b: PLAYER_ID,
      },
    ]);
  });
});

describe("a refused jettison of a scooped escape capsule", () => {
  it("should do nothing and keep the entry with its crew when the content has no capsule model", () => {
    expectNoEffect(() => flying([CAPSULE_ENTRY], jettisonOptions()));
  });

  it("should name the cap and keep the entry with its crew in a world at the debris cap", () => {
    // The debris gate admits a piece below 0.95 x 256 = 243.2 live entities.
    expectNoEffect(
      () => crowded([CAPSULE_ENTRY, FOOD], 244),
      [{ kind: "jettisonRefused", reason: "cap" }],
    );
  });
});

describe("a crewless jettison with the capsule model in the content", () => {
  it("should throw a tumbling cargo pod whose orientation comes after the six jitter draws", () => {
    // Arrange
    const scene = flying([FOOD], withCapsule());

    // Act
    request(scene);

    // Assert
    const pod = onlyEntity(scene.world);
    expect(pod).toMatchObject({ kind: "cargo", podCommodity: "food" });
    const stream = ejectFork(scene);
    for (let i = 0; i < 6; i += 1) rngNext(stream);
    expect(pod.orientation).toEqual(randomQuaternion(stream));
  });

  it("should hash the same, tick by tick, as without the capsule model", () => {
    const withModel = flying([FOOD, GOLD, FOOD], withCapsule());
    const without = flying([FOOD, GOLD, FOOD], jettisonOptions());

    const run = (scene: JettisonScene): string[] =>
      Array.from({ length: 180 }, (_, tick) => {
        stepJettison(scene, tick < 130 ? JETTISON : undefined);
        return hashWorld(scene.player, scene.world, scene.combat);
      });

    expect(run(withModel)).toEqual(run(without));
    expect(withModel.combat.hold).toEqual([]);
  });
});

// Helpers

const { layout: LAYOUT, config } = laveFixture();

/** Local forward: the nose points along -Z. */
const LOCAL_FORWARD = vec(0, 0, -1);

/** The Cobra's aft eject point's direction, which the push out of the box keeps. */
const EJECT_NORMAL = normalizeVec(PLAYER_AFT_EJECT_POSITION);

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

const CREW: CrewRecord = {
  seed: [1, 2, 3, 4, 5, 6],
  originSystem: 7,
  legalStatus: 12,
  insuranceCredits: 250,
};

/** A scooped capsule in the hold: one tonne of slaves with its crew. */
const CAPSULE_ENTRY: HoldPod = { commodity: "slaves", amount: 1, crew: CREW };

const FOOD: HoldPod = { commodity: "food", amount: 1 };
const GOLD: HoldPod = { commodity: "gold", amount: 7 };

/** The jettison options with the capsule model in the debris content. */
function withCapsule(): StepOptions {
  const base = jettisonOptions();
  const combat = base.combat;
  const debris = combat?.debris;
  if (combat === undefined || debris === undefined) {
    throw new Error("the jettison options have no debris content");
  }
  return {
    ...base,
    combat: { ...combat, debris: { ...debris, capsule: MODEL } },
  };
}

/** The player at `speed` m/s with `hold`, alone in its world. */
function flying(
  hold: readonly HoldPod[],
  options: StepOptions = withCapsule(),
  speed = 100,
): JettisonScene {
  const combat = createPlayerCombatState();
  combat.hold = hold.map((pod) => ({ ...pod }));
  return {
    player: playerInFlight(speed),
    world: createWorld(24),
    combat,
    options,
  };
}

/** The player with `hold` and `count` pods adrift far away. */
function crowded(hold: readonly HoldPod[], count: number): JettisonScene {
  const scene = flying(hold);
  for (let i = 0; i < count; i += 1) {
    spawnPiece(scene.world, vec(100_000 + 1_000 * i, 0, 0));
  }
  return scene;
}

/** The jettison stage alone, without the world step of the tick. */
function request({
  player,
  world,
  combat,
  options,
}: JettisonScene): SimEvent[] {
  return stepPlayerJettison(combat, {
    player,
    world,
    layout: LAYOUT,
    config,
    intent: JETTISON,
    options,
    firedThisTick: false,
  });
}

/** A jettison request in `scene` must leave what no request leaves, and add only `refusal`. */
function expectNoEffect(
  scene: () => JettisonScene,
  refusal: readonly SimEvent[] = [],
): void {
  const requested = scene();
  const idle = scene();

  const events = stepJettison(requested, JETTISON);
  const idleEvents = stepJettison(idle);

  expect(events).toEqual([...idleEvents, ...refusal]);
  expect(requested.combat).toEqual(idle.combat);
  expect(requested.combat.hold[0]).toEqual(CAPSULE_ENTRY);
  expect(hashWorld(requested.player, requested.world, requested.combat)).toBe(
    hashWorld(idle.player, idle.world, idle.combat),
  );
}

/** The stateless `eject` fork of the player's dump on the scene's tick. */
function ejectFork({ world, player }: JettisonScene): RngState {
  return createRngState(
    mix32(forkSeed(world.worldSeed, PLAYER_ID, "eject"), player.tick),
  );
}

/** `(randf() - randf()) / 100` per axis from the dump's own fork. */
function jitterOf(scene: JettisonScene): Vec3 {
  const stream = ejectFork(scene);
  const axis = (): number => (rngNext(stream) - rngNext(stream)) / 100;
  const x = axis();
  const y = axis();
  return vec(x, y, axis());
}

function onlyEntity(world: World): Entity {
  const [entity, ...others] = world.store.live;
  if (entity === undefined || others.length > 0) {
    throw new Error("expected one entity in the world");
  }
  return entity;
}

/** A pirate with an AI 5 km ahead of the player. */
function spawnPirate(world: World): Entity {
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey: "mamba",
      scanClass: "CLASS_NEUTRAL",
      position: add(FAR, vec(0, 0, -5_000)),
      orientation: identity(),
      radius: 30,
      maxEnergy: 85,
      ai: createPriorityAi("pirate", 0),
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

function expectClose(actual: Vec3, expected: Vec3): void {
  for (const axis of ["x", "y", "z"] as const) {
    expect(actual[axis], axis).toBeCloseTo(expected[axis], 9);
  }
}
