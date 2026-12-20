// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * An NPC that is losing a fight abandons its ship (plan 32-07, AI-10, AI-17):
 * the end of Oolite's `takeEnergyDamage:` and its `abandonShip`
 * (`ShipEntity.m:11566-11572`, `:11576-11638`, pin 7437f22).
 *
 * The cases stage hits through the combat step (`resolveShots`) with the
 * ejection facts, as the app will from plan 32-14 on, and observe the world
 * and the events a listening AI module receives, in the order it receives
 * them.
 */

import { describe, expect, it } from "vitest";

import { createTestPilotAi } from "../../../src/sim/ai/pilots/test-pilot.js";
import { createShuttleAi } from "../../../src/sim/ai/priority.js";
import { AI_REGISTRY } from "../../../src/sim/ai/registry.js";
import type { AiEvent, AiModule } from "../../../src/sim/ai/types.js";
import type { HitReaction, HitRecord } from "../../../src/sim/combat/ledger.js";
import { DEFAULT_LASER_MOUNTS } from "../../../src/sim/combat/mounts.js";
import { resolveShots } from "../../../src/sim/combat/step.js";
import type { StepOptions } from "../../../src/sim/flight/step.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import {
  add,
  identity,
  length,
  normalizeVec,
  scale,
  sub,
  vec,
} from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import type { AiShipKind, NpcStepFacts } from "../../../src/sim/npc/stats.js";
import { DT } from "../../../src/sim/time.js";
import {
  crewRuleOf,
  npcHasEscapePod,
  shouldAbandon,
} from "../../../src/sim/world/abandon.js";
import {
  ESCAPE_CAPSULE_KEY,
  isEscapeCapsule,
} from "../../../src/sim/world/capsule.js";
import type { CapsuleModel } from "../../../src/sim/world/capsule.js";
import { makeCrew } from "../../../src/sim/world/crew-character.js";
import { DEBRIS_ENTITY_LIMIT } from "../../../src/sim/world/debris.js";
import type { DebrisContent } from "../../../src/sim/world/debris.js";
import type { Entity, SpawnInit } from "../../../src/sim/world/entity.js";
import { NO_ENTITY } from "../../../src/sim/world/ids.js";
import type { EntityId } from "../../../src/sim/world/ids.js";
import { hashWorld } from "../../../src/sim/world/serialize.js";
import type { AiRegistry } from "../../../src/sim/world/step.js";
import {
  createWorld,
  liveEntityCount,
  spawnEntity,
} from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { rowSystemFacts } from "../../helpers/ai-facts.js";
import { committedCrewContent } from "../../helpers/crew-content.js";
import { debrisFixtureWithBoxes } from "../../helpers/debris-fixture.js";
import { laveFixture } from "../../helpers/lave.js";
import { realNpcFlightTable } from "../../helpers/npc-flight.js";
import { FAR, playerInFlight } from "../../helpers/scoop-scenario.js";

describe("npcHasEscapePod", () => {
  it("should fit every ship of a kind whose chance is 1 and none of a kind whose chance is 0", () => {
    // Arrange
    const scene = fight();
    const { world, trader, pirate } = scene;

    // Act
    const fitted = npcHasEscapePod(world, trader, KINDS);
    const bare = npcHasEscapePod(world, pirate, KINDS);

    // Assert
    expect([fitted, bare]).toEqual([true, false]);
  });

  it("should fit no ship when the step has no ship kinds", () => {
    // Arrange
    const { world, trader } = fight();

    // Act
    const fitted = npcHasEscapePod(world, trader, undefined);

    // Assert
    expect(fitted).toBe(false);
  });
});

describe("shouldAbandon", () => {
  it("should roll one hit in four, keyed by the ship, the tick and the hit's ordinal", () => {
    // Arrange
    const { world, trader } = fight();

    // Act: the ticks of 1..40 on which the first and the second hit pass.
    const passing = (ordinal: number): number[] =>
      TICKS_1_TO_40.filter(
        (tick) =>
          shouldAbandon(
            world,
            trader,
            LOW_HIT,
            KINDS,
            CAPSULE,
            tick,
            ordinal,
          ) !== undefined,
      );

    // Assert: the pinned streams of world seed 0x5eed3207 and ship 101.
    expect(passing(0)).toEqual(PASSING_FIRST_HITS);
    expect(passing(1)).toEqual(PASSING_SECOND_HITS);
  });

  it("should refuse a passing roll when the content has no capsule model", () => {
    // Arrange
    const scene = fight();
    const tick = tickWithRolls(scene, [true]);

    // Act
    const stream = shouldAbandon(
      scene.world,
      scene.trader,
      LOW_HIT,
      KINDS,
      undefined,
      tick,
      0,
    );

    // Assert
    expect(stream).toBeUndefined();
  });
});

describe("crewRuleOf", () => {
  it("should cast a populated trader's crew in the ship's own role with a drawn origin", () => {
    // Arrange
    const { world, trader } = fight();

    // Act
    const rule = crewRuleOf(world, trader, KINDS);

    // Assert
    expect(rule).toEqual({ role: "trader", origin: { kind: "drawn" } });
  });
});

describe("resolveShots with the ejection facts", () => {
  it("should launch a crewed capsule out of a trader that is losing the fight", () => {
    // Arrange: 10 of 200 energy, a pod, and a hit for 8 whose roll passes.
    const scene = fight();
    const { world, trader, pirate } = scene;
    const tick = tickWithRolls(scene, [true]);

    // Act
    strike(scene, tick, [hit(pirate, trader, 8)]);

    // Assert: the crew is the trader's own, wanted as the trader was.
    const capsule = onlyCapsule(world);
    expect(capsule).toMatchObject({
      specKey: ESCAPE_CAPSULE_KEY,
      ownerId: trader.id,
      podCommodity: "slaves",
      podAmount: 1,
      ai: createShuttleAi(tick + 1),
      crew: makeCrew(
        {
          worldSeed: WORLD_SEED,
          shipId: trader.id,
          tick,
          role: "trader",
          bounty: TRADER_BOUNTY,
          origin: { kind: "drawn" },
        },
        CREW,
      ),
    });
    expect(capsule.crew?.legalStatus).toBe(TRADER_BOUNTY);
  });

  it("should throw the capsule clear of the trader at 100 m/s on top of the trader's forward speed", () => {
    // Arrange
    const scene = fight();
    const { world, trader, pirate } = scene;

    // Act
    strike(scene, tickWithRolls(scene, [true]), [hit(pirate, trader, 8)]);

    // Assert: the Cobra's eject point "0.0 -13.25 -23.8" pushed three capsule
    // radii of 5.8928 m along its own direction, out of the box grown by one.
    const capsule = onlyCapsule(world);
    const offset = sub(capsule.position, trader.position);
    expectClose(offset, vec(0, -21.8492, 39.2461));
    const thrown = add(
      vec(0, 0, -TRADER_SPEED),
      scale(normalizeVec(offset), 100),
    );
    expect(length(sub(capsule.velocity, thrown))).toBeLessThan(2);
  });

  it("should leave the trader a hulk with no crew, AI, target, group or owner", () => {
    // Arrange: a trader busy with the pirate, in a group, owned by its leader.
    const scene = fight();
    const { world, trader, pirate } = scene;
    const leader = spawnShip(world, vec(0, 3_000, -3_000), {
      specKey: "adder",
    });
    joinGroupOf(world, leader, [trader]);
    trader.nav.behaviour = "FLEE_TARGET";
    trader.nav.targetId = pirate.id;
    trader.nav.desiredSpeed = 350;
    trader.steer.frustration = 3;

    // Act
    strike(scene, tickWithRolls(scene, [true]), [hit(pirate, trader, 8)]);

    // Assert
    expect(trader).toMatchObject({
      hulk: true,
      crew: null,
      escapePodsLaunched: 1,
      ai: null,
      scanClass: "CLASS_CARGO",
      groupId: NO_ENTITY,
      ownerId: NO_ENTITY,
      nav: { behaviour: "IDLE", desiredSpeed: 0, targetId: NO_ENTITY },
      steer: { frustration: 0 },
    });
  });

  it("should tell the trader's AI of the attack and then of the launch, before the AI is gone", () => {
    // Arrange
    const scene = fight();
    const { world, trader, pirate, heard } = scene;

    // Act
    strike(scene, tickWithRolls(scene, [true]), [hit(pirate, trader, 8)]);

    // Assert
    expect(heard).toEqual([
      { to: trader.id, name: "shipAttacked", a: pirate.id },
      {
        to: trader.id,
        name: "shipLaunchedEscapePod",
        a: onlyCapsule(world).id,
      },
      { to: pirate.id, name: "shipAttackedOther", a: trader.id },
    ]);
  });

  it("should tell the trader's AI of an earlier hit of the tick before the hit that makes it abandon", () => {
    // Arrange: two hits in one call, the first roll failing, the second passing.
    const scene = fight();
    const { world, trader, pirate, heard } = scene;
    const tick = tickWithRolls(scene, [false, true]);

    // Act
    strike(scene, tick, [hit(pirate, trader, 1), hit(pirate, trader, 1)]);

    // Assert
    expect(heard.filter((event) => event.to === trader.id)).toEqual([
      { to: trader.id, name: "shipAttacked", a: pirate.id },
      { to: trader.id, name: "shipAttacked", a: pirate.id },
      {
        to: trader.id,
        name: "shipLaunchedEscapePod",
        a: onlyCapsule(world).id,
      },
    ]);
    expect(heard.filter((event) => event.to === pirate.id)).toEqual([
      { to: pirate.id, name: "shipAttackedOther", a: trader.id },
      { to: pirate.id, name: "shipAttackedOther", a: trader.id },
    ]);
  });

  it("should answer a passing roll in a world too full for a capsule exactly as without the ejection facts", () => {
    // Arrange: the pirate hits a bystander first, then the trader.
    const run = (options: StepOptions): { heard: Heard[]; hash: string } => {
      const scene = fight();
      const { world, trader, pirate } = scene;
      const bystander = spawnShip(world, vec(0, -3_000, -3_000), LISTENING);
      const tick = tickWithRolls(scene, [true]);
      fillToDebrisLimit(world);
      strike(
        scene,
        tick,
        [hit(pirate, bystander, 1), hit(pirate, trader, 8)],
        options,
      );
      return { heard: scene.heard, hash: hashWorld(scene.player, world) };
    };

    // Act
    const refused = run(EJECTION);
    const without = run(NO_EJECTION);

    // Assert: queued, so in the order the hits were made.
    expect(refused.heard.map(({ to, name }) => [to, name])).toEqual([
      [BYSTANDER_ID, "shipAttacked"],
      [PIRATE_ID, "shipAttackedOther"],
      [TRADER_ID, "shipAttacked"],
      [PIRATE_ID, "shipAttackedOther"],
    ]);
    expect(refused).toEqual(without);
  });

  it("should answer a passing roll without a capsule model exactly as without the ejection facts", () => {
    // Arrange
    const run = (options: StepOptions): { heard: Heard[]; hash: string } => {
      const scene = fight();
      const { world, trader, pirate } = scene;
      const bystander = spawnShip(world, vec(0, -3_000, -3_000), LISTENING);
      strike(
        scene,
        tickWithRolls(scene, [true]),
        [hit(pirate, bystander, 1), hit(pirate, trader, 8)],
        options,
      );
      return { heard: scene.heard, hash: hashWorld(scene.player, world) };
    };

    // Act
    const refused = run(EJECTION_WITHOUT_CAPSULE);
    const without = run(NO_EJECTION);

    // Assert
    expect(refused.heard.map(({ to, name }) => [to, name])).toEqual([
      [BYSTANDER_ID, "shipAttacked"],
      [PIRATE_ID, "shipAttackedOther"],
      [TRADER_ID, "shipAttacked"],
      [PIRATE_ID, "shipAttackedOther"],
    ]);
    expect(refused).toEqual(without);
  });

  it("should report a hit on a clean trader to the police in range", () => {
    // Arrange
    const scene = fight({ bounty: 0 });
    const { world, trader, pirate, heard } = scene;
    const police = spawnShip(world, vec(0, 5_000, -3_000), POLICE);

    // Act
    strike(scene, tickWithRolls(scene, [true]), [hit(pirate, trader, 8)]);

    // Assert
    expect(heard.filter((event) => event.to === police.id)).toEqual([
      { to: police.id, name: "offenceCommittedNearby", a: pirate.id },
    ]);
  });

  it("should abandon on a hit by the trader's own owner, which is no attack and no offence", () => {
    // Arrange: the same clean trader and police ship, the shooter its owner.
    const scene = fight({ bounty: 0 });
    const { world, trader, pirate, heard } = scene;
    spawnShip(world, vec(0, 5_000, -3_000), POLICE);
    trader.ownerId = pirate.id;

    // Act
    strike(scene, tickWithRolls(scene, [true]), [hit(pirate, trader, 8)]);

    // Assert
    const capsule = onlyCapsule(world);
    expect(heard).toEqual([
      { to: trader.id, name: "shipLaunchedEscapePod", a: capsule.id },
    ]);
    expect(trader).toMatchObject({ hulk: true, ai: null, ownerId: NO_ENTITY });
    expect(capsule.ownerId).toBe(trader.id);
  });

  it("should release the trader's escort and keep the trader as the capsule's owner", () => {
    // Arrange: an escort in the group the trader founded.
    const scene = fight();
    const { world, trader, pirate } = scene;
    const escort = spawnShip(world, vec(200, 0, -3_000), {
      specKey: "adder",
      ownerId: trader.id,
    });
    joinGroupOf(world, trader, [escort]);

    // Act
    strike(scene, tickWithRolls(scene, [true]), [hit(pirate, trader, 8)]);

    // Assert
    expect(escort).toMatchObject({ groupId: NO_ENTITY, ownerId: NO_ENTITY });
    expect(trader).toMatchObject({ groupId: NO_ENTITY, ownerId: NO_ENTITY });
    expect(onlyCapsule(world)).toMatchObject({
      ownerId: trader.id,
      groupId: NO_ENTITY,
    });
  });

  it("should leave a hulk as it is when it is hit again", () => {
    // Arrange: the first hit of the call makes the trader abandon.
    const scene = fight();
    const { world, trader, pirate, heard } = scene;
    const tick = tickWithRolls(scene, [true, true]);

    // Act
    strike(scene, tick, [hit(pirate, trader, 1), hit(pirate, trader, 1)]);

    // Assert: one capsule, and nothing for a ship without an AI to hear.
    expect(capsules(world)).toHaveLength(1);
    expect(heard.filter((event) => event.to === trader.id)).toHaveLength(2);
    expect(trader.escapePodsLaunched).toBe(1);
  });

  it("should change nothing of a step without the ejection facts", () => {
    // Arrange
    const scene = fight();
    const { world, trader, pirate, heard } = scene;

    // Act
    strike(
      scene,
      tickWithRolls(scene, [true]),
      [hit(pirate, trader, 8)],
      NO_EJECTION,
    );

    // Assert: the hash of this step as it was before the abandonment existed.
    expect(capsules(world)).toEqual([]);
    expect(heard).toEqual([
      { to: trader.id, name: "shipAttacked", a: pirate.id },
      { to: pirate.id, name: "shipAttackedOther", a: trader.id },
    ]);
    expect(hashWorld(scene.player, world)).toBe(HASH_WITHOUT_EJECTION);
  });
});

// Helpers

const { layout } = laveFixture();

const WORLD_SEED = 0x5eed_3207;

/** The ids of a `fight`: the trader, the pirate, and the next ship spawned. */
const TRADER_ID = 101;
const PIRATE_ID = 102;
const BYSTANDER_ID = 103;

const TRADER_BOUNTY = 12;
const TRADER_SPEED = 30;

const TICKS_1_TO_40 = Array.from({ length: 40 }, (_, index) => index + 1);

/** The ticks of 1..40 on which the trader's first hit of the tick rolls a pass. */
const PASSING_FIRST_HITS: readonly number[] = [11, 13, 20, 22, 27, 35, 36, 39];

/** The same for its second hit of the tick. */
const PASSING_SECOND_HITS: readonly number[] = [
  4, 8, 11, 18, 22, 24, 25, 26, 27, 30, 37,
];

/** The world hash of the last case's step on the tree before plan 32-07. */
const HASH_WITHOUT_EJECTION = "2a4d2ddb";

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

const DEBRIS_WITHOUT_CAPSULE: DebrisContent = debrisFixtureWithBoxes();
const DEBRIS: DebrisContent = { ...DEBRIS_WITHOUT_CAPSULE, capsule: CAPSULE };

const CREW = committedCrewContent();

/** A ship kind with only its pod chance set apart from the next. */
function kind(specKey: string, hasEscapePod: number): AiShipKind {
  return {
    specKey,
    maxCargo: 0,
    hasScoop: 0,
    hyperspaceMotor: true,
    weaponFacings: 1,
    turretCount: 0,
    missileCapacity: 0,
    weapons: {
      fore: "EQ_WEAPON_PULSE_LASER",
      aft: "EQ_WEAPON_NONE",
      port: "EQ_WEAPON_NONE",
      starboard: "EQ_WEAPON_NONE",
    },
    hasEscapePod,
  };
}

/** Every Cobra trader carries a pod; no Mamba, Adder or Viper does. */
const KINDS: readonly AiShipKind[] = [
  kind("cobra3-trader", 1),
  kind("mamba", 0),
  kind("adder", 0),
  kind("viper", 0),
];

const NPC: NpcStepFacts = {
  flight: realNpcFlightTable(),
  debris: DEBRIS,
  system: { ...rowSystemFacts(), shipKinds: KINDS },
};

const NO_EJECTION: StepOptions = {
  combat: { mounts: DEFAULT_LASER_MOUNTS, debris: DEBRIS },
};

const EJECTION: StepOptions = {
  combat: {
    mounts: DEFAULT_LASER_MOUNTS,
    debris: DEBRIS,
    ejection: { crew: CREW },
  },
};

const EJECTION_WITHOUT_CAPSULE: StepOptions = {
  combat: {
    mounts: DEFAULT_LASER_MOUNTS,
    debris: DEBRIS_WITHOUT_CAPSULE,
    ejection: { crew: CREW },
  },
};

/** One event a listening module received: recipient, name and `a`. */
interface Heard {
  readonly to: EntityId;
  readonly name: AiEvent["name"];
  readonly a: EntityId | null;
}

/** A trader low on energy and the pirate that shoots it, both listening. */
interface Fight {
  readonly world: World;
  readonly player: FlightState;
  readonly registry: AiRegistry;
  readonly heard: Heard[];
  readonly trader: Entity;
  readonly pirate: Entity;
}

/** What a ship with the listening AI is spawned with. */
const LISTENING: Partial<SpawnInit> = { specKey: "adder" };

/** A police Viper with the listening AI. */
const POLICE: Partial<SpawnInit> = {
  specKey: "viper",
  scanClass: "CLASS_POLICE",
  role: "police",
};

/**
 * A ship at `offset` from `FAR`, nose to -Z, carrying the test-pilot key, which
 * a `fight` serves with a module that records every event and does nothing.
 */
function spawnShip(
  world: World,
  offset: Vec3,
  extra: Partial<SpawnInit>,
): Entity {
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey: "adder",
      scanClass: "CLASS_NEUTRAL",
      position: add(FAR, offset),
      orientation: identity(),
      radius: 30,
      maxEnergy: 200,
      ai: createTestPilotAi(0),
      ...extra,
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

/**
 * A Cobra trader with a pod at 10 of 200 energy, flying at 30 m/s, wanted for
 * `bounty`, and a Mamba pirate 3 km beside it.
 */
function fight(extra: { bounty?: number } = {}): Fight {
  const heard: Heard[] = [];
  const listening: AiModule = {
    think: () => undefined,
    onEvent: (ctx, event) => {
      heard.push({ to: ctx.self, name: event.name, a: event.a ?? null });
    },
  };
  const world = createWorld(WORLD_SEED);
  const trader = spawnShip(world, vec(0, 0, -3_000), {
    specKey: "cobra3-trader",
    radius: 72,
    speed: TRADER_SPEED,
    role: "trader",
    bounty: extra.bounty ?? TRADER_BOUNTY,
  });
  trader.energy = 10;
  const pirate = spawnShip(world, vec(3_000, 0, -3_000), {
    specKey: "mamba",
    role: "pirate",
  });
  return {
    world,
    player: playerInFlight(),
    registry: { ...AI_REGISTRY, "test-pilot": listening },
    heard,
    trader,
    pirate,
  };
}

/** A laser hit of `amount` by `source` on `target`. */
function hit(source: Entity, target: Entity, amount: number): HitRecord {
  return {
    kind: "laser",
    source: source.id,
    target: target.id,
    amount,
    sourcePosition: source.position,
  };
}

/** The reaction of a hit that leaves the trader 2 of its 200 energy. */
const LOW_HIT: HitReaction = {
  victim: TRADER_ID,
  aggressor: PIRATE_ID,
  kind: "laser",
  lethal: false,
  energyRemaining: 2,
  amount: 8,
};

/**
 * The first tick on which the trader's abandon rolls come out as `rolls`, one
 * per hit of the tick in order. Asked of an uncrowded world: the roll itself is
 * keyed by the ship, the tick and the ordinal alone.
 */
function tickWithRolls(scene: Fight, rolls: readonly boolean[]): number {
  const { world, trader } = scene;
  const passes = (tick: number, ordinal: number): boolean =>
    shouldAbandon(world, trader, LOW_HIT, KINDS, CAPSULE, tick, ordinal) !==
    undefined;
  const tick = Array.from({ length: 2_000 }, (_, index) => index + 1).find(
    (candidate) =>
      rolls.every((pass, ordinal) => passes(candidate, ordinal) === pass),
  );
  if (tick === undefined) throw new Error("no tick rolls that way");
  return tick;
}

/** One combat step on `tick` with `records` as its damage. */
function strike(
  scene: Fight,
  tick: number,
  records: readonly HitRecord[],
  options: StepOptions = EJECTION,
): void {
  scene.player.tick = tick;
  resolveShots(
    scene.world,
    true,
    scene.player,
    undefined,
    [],
    options,
    DT,
    layout,
    scene.registry,
    undefined,
    records,
    NPC,
  );
}

function capsules(world: World): Entity[] {
  return world.store.live.filter((entity) => isEscapeCapsule(entity));
}

/** The world's one capsule. */
function onlyCapsule(world: World): Entity {
  const [capsule, ...rest] = capsules(world);
  if (capsule === undefined || rest.length > 0) {
    throw new Error(`${String(rest.length + 1)} capsules, or none`);
  }
  return capsule;
}

/** Put `members` in the group `founder` founds, each owned by the founder. */
function joinGroupOf(world: World, founder: Entity, members: Entity[]): void {
  world.groups = [{ id: founder.id, leader: founder.id }];
  for (const member of [founder, ...members]) member.groupId = founder.id;
  for (const member of members) member.ownerId = founder.id;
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
