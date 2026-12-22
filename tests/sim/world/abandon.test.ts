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
 * them. The crew cases build each ship through the function that makes it in
 * play (the populator's builders and the station's launches), so a rule that
 * reads a creation marker is checked against the marker the creation writes.
 */

import { describe, expect, it } from "vitest";

import { createTestPilotAi } from "../../../src/sim/ai/pilots/test-pilot.js";
import {
  createPriorityAi,
  createShuttleAi,
} from "../../../src/sim/ai/priority.js";
import { configurationAppointGroupLeader } from "../../../src/sim/ai/priority/configurations-pirate.js";
import { AI_REGISTRY } from "../../../src/sim/ai/registry.js";
import type {
  AiContext,
  AiEvent,
  AiModule,
} from "../../../src/sim/ai/types.js";
import type { HitReaction, HitRecord } from "../../../src/sim/combat/ledger.js";
import { DEFAULT_LASER_MOUNTS } from "../../../src/sim/combat/mounts.js";
import { resolveShots } from "../../../src/sim/combat/step.js";
import type { StepOptions } from "../../../src/sim/flight/step.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import { createRngState } from "../../../src/sim/rng.js";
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
import { createShipControl } from "../../../src/sim/world/control-impl.js";
import { makeCrew } from "../../../src/sim/world/crew-character.js";
import { DEBRIS_ENTITY_LIMIT } from "../../../src/sim/world/debris.js";
import type { DebrisContent } from "../../../src/sim/world/debris.js";
import { DOPPELGANGER_SPEC_KEY } from "../../../src/sim/world/doppelganger.js";
import type { Entity, SpawnInit } from "../../../src/sim/world/entity.js";
import {
  MAIN_STATION_ID,
  NO_ENTITY,
  PLAYER_ID,
} from "../../../src/sim/world/ids.js";
import type { EntityId } from "../../../src/sim/world/ids.js";
import { setUpEscorts } from "../../../src/sim/world/population/escorts.js";
import type {
  GroupPlan,
  PlannedPopShip,
} from "../../../src/sim/world/population/groups.js";
import {
  createPlannedShip,
  finishShips,
} from "../../../src/sim/world/population/kit.js";
import type { SystemFacts } from "../../../src/sim/world/population/plan.js";
import {
  buildInterceptors,
  buildPolicePatrol,
  buildStationPatrol,
} from "../../../src/sim/world/population/police.js";
import {
  buildStationLaunchShip,
  buildStationPatrolShip,
  buildTrafficLaunchShip,
  spawnPlannedGroups,
} from "../../../src/sim/world/population/spawn.js";
import type { StationLaunchSpawn } from "../../../src/sim/world/population/spawn.js";
import type { PopulationDraws } from "../../../src/sim/world/population/streams.js";
import { hashWorld } from "../../../src/sim/world/serialize.js";
import {
  parseWorldSnapshot,
  restoreWorld,
  snapshotWorld,
} from "../../../src/sim/world/snapshot.js";
import { stepWorld } from "../../../src/sim/world/step.js";
import type { AiRegistry } from "../../../src/sim/world/step.js";
import { createWorldView } from "../../../src/sim/world/view-impl.js";
import {
  createWorld,
  liveEntityCount,
  spawnEntity,
} from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { rowSystemFacts } from "../../helpers/ai-facts.js";
import { committedAiTrafficContent } from "../../helpers/ai-world.js";
import { committedCrewContent } from "../../helpers/crew-content.js";
import { debrisFixtureWithBoxes } from "../../helpers/debris-fixture.js";
import { laveFixture } from "../../helpers/lave.js";
import { realNpcFlightTable } from "../../helpers/npc-flight.js";
import {
  committedPopulationRecords,
  factsFromFixture,
  loadPopulationFixture,
} from "../../helpers/population-fixtures.js";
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

  it("should fit no ship of a kind that names no pod chance", () => {
    // Arrange
    const { world, trader } = fight();

    // Act
    const fitted = npcHasEscapePod(world, trader, [kind("cobra3-trader")]);

    // Assert
    expect(fitted).toBe(false);
  });

  it("should fit about a quarter of the ships of a kind whose chance is a quarter", () => {
    // Arrange: 200 Cobras, each with its own fitting roll.
    const world = createWorld(WORLD_SEED);
    const cobras = Array.from({ length: 200 }, (_, index) =>
      spawnShip(world, vec(0, 500 * index, -3_000), {
        specKey: "cobra3-trader",
      }),
    );

    // Act
    const fitted = cobras.filter((cobra) =>
      npcHasEscapePod(world, cobra, [kind("cobra3-trader", 0.25)]),
    );

    // Assert: 50 expected, with a standard deviation of about 6.
    expect(fitted.length).toBeGreaterThan(30);
    expect(fitted.length).toBeLessThan(70);
  });

  it.each<{ ship: string; change: (ship: Entity) => void }>([
    {
      ship: "a hulk",
      change: (ship) => {
        ship.hulk = true;
      },
    },
    {
      ship: "a ship whose pod has left",
      change: (ship) => {
        ship.escapePodsLaunched = 1;
      },
    },
    {
      ship: "a ship destroyed this tick",
      change: (ship) => {
        ship.dead = true;
      },
    },
    {
      ship: "the player's doppelganger",
      change: (ship) => {
        ship.specKey = DOPPELGANGER_SPEC_KEY;
      },
    },
    {
      ship: "an escape capsule",
      change: (ship) => {
        ship.specKey = ESCAPE_CAPSULE_KEY;
      },
    },
  ])("should fit no pod to $ship, whatever its kind's chance", ({ change }) => {
    // Arrange
    const { world, trader } = fight();
    change(trader);

    // Act
    const fitted = npcHasEscapePod(world, trader, EVERY_KIND_FITTED);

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

  it.each([
    { energy: 24.999, damage: 1, abandons: true },
    // An eighth of the 200 exactly is not below it.
    { energy: 25, damage: 1, abandons: false },
    // Below 64 and below twice the damage.
    { energy: 25, damage: 13, abandons: true },
    { energy: 63, damage: 32, abandons: true },
    { energy: 63, damage: 31, abandons: false },
    { energy: 64, damage: 1_000, abandons: false },
  ])(
    "should answer $abandons for a ship of 200 energy left with $energy by a hit for $damage, on a passing roll",
    ({ energy, damage, abandons }) => {
      // Arrange
      const scene = fight();
      const tick = tickWithRolls(scene, [true]);
      const reaction = { ...LOW_HIT, energyRemaining: energy, amount: damage };

      // Act
      const stream = shouldAbandon(
        scene.world,
        scene.trader,
        reaction,
        KINDS,
        CAPSULE,
        tick,
        0,
      );

      // Assert
      expect(stream !== undefined).toBe(abandons);
    },
  );
});

describe("crewRuleOf", () => {
  it.each(["trader", "pirate", "hunter", "shuttle"])(
    "should cast the crew of a %s the populator added in the ship's own role, with a drawn origin",
    (role) => {
      // Arrange
      const { world, ships } = populated(plannedShip(role));

      // Act
      const rules = ships.map((ship) => crewRuleOf(world, ship, SHIP_KINDS));

      // Assert
      expect(rules).toEqual([{ role, origin: DRAWN }]);
    },
  );

  it.each<PoliceCase>([
    {
      made: "a lane patrol of Vipers",
      build: () => buildPolicePatrol(LAVE_FACTS, RECORDS, halfDraws()),
      role: "police",
    },
    {
      made: "a lane patrol of Viper Interceptors",
      build: () => buildPolicePatrol(HIGH_TECH_FACTS, RECORDS, halfDraws()),
      role: "interceptor",
    },
    {
      made: "the populator's station patrol on a Viper",
      build: () => buildStationPatrol(LAVE_FACTS, RECORDS, halfDraws()),
      role: "police",
    },
    {
      made: "the populator's station patrol on a Viper Interceptor",
      build: () => buildStationPatrol(HIGH_TECH_FACTS, RECORDS, halfDraws()),
      role: "interceptor",
    },
    {
      made: "a witchpoint wing",
      build: () => buildInterceptors(LAVE_FACTS, RECORDS, halfDraws()),
      role: "interceptor",
    },
  ])(
    "should cast the crew of $made as the $role it was created as, with a drawn origin",
    ({ build, role }) => {
      // Arrange
      const { world, ships } = populated(build());

      // Act
      const rules = ships.map((ship) => crewRuleOf(world, ship, SHIP_KINDS));

      // Assert
      expect(ships.length).toBeGreaterThan(0);
      expect(rules).toEqual(ships.map(() => ({ role, origin: DRAWN })));
    },
  );

  it.each<PoliceCase>([
    {
      made: "a lane patrol of Vipers",
      build: () => buildPolicePatrol(LAVE_FACTS, RECORDS, halfDraws()),
      role: "police",
    },
    {
      made: "a lane patrol of Viper Interceptors",
      build: () => buildPolicePatrol(HIGH_TECH_FACTS, RECORDS, halfDraws()),
      role: "interceptor",
    },
    {
      made: "a witchpoint wing",
      build: () => buildInterceptors(LAVE_FACTS, RECORDS, halfDraws()),
      role: "interceptor",
    },
  ])(
    "should keep the crew of $made as created once a ship has taken the wingman role to escort its leader",
    ({ build, role }) => {
      // Arrange: what the police script does on a patrol
      // (`configurationEscortGroupLeader`): the role, then the offer.
      const { world, ships } = populated(build());
      const [leader, ...wingmen] = ships;
      for (const wingman of wingmen) {
        wingman.role = "wingman";
        wingman.ownerId = leader?.id ?? NO_ENTITY;
      }

      // Act
      const rules = wingmen.map((ship) => crewRuleOf(world, ship, SHIP_KINDS));

      // Assert
      expect(wingmen.length).toBeGreaterThan(0);
      expect(rules).toEqual(wingmen.map(() => ({ role, origin: DRAWN })));
    },
  );

  it.each(["police", "interceptor"])(
    "should cast the crew of a police launch on a %s hull as police from its home system",
    (hull) => {
      // Arrange
      const { world, ship } = launched(
        buildStationLaunchShip(
          { kind: "police", role: hull },
          RECORDS,
          LAVE,
          halfDraws(),
          0,
          NO_ENTITY,
        ),
      );

      // Act
      const rule = crewRuleOf(world, ship, SHIP_KINDS);

      // Assert
      expect(rule).toEqual({ role: "police", origin: HOME });
    },
  );

  it.each([
    { hull: "police", role: "police" },
    { hull: "hunter", role: "hunter" },
  ])(
    "should cast the crew of a defence launch on a $hull hull as $role from its home system",
    ({ hull, role }) => {
      // Arrange
      const { world, ship } = launched(
        buildStationLaunchShip(
          { kind: "defence", role: hull },
          RECORDS,
          LAVE,
          halfDraws(),
          0,
          NO_ENTITY,
        ),
      );

      // Act
      const rule = crewRuleOf(world, ship, SHIP_KINDS);

      // Assert
      expect(rule).toEqual({ role, origin: HOME });
    },
  );

  it.each(["police", "interceptor"])(
    "should cast the crew of a patrol the station launched on a %s hull as police from its home system",
    (hull) => {
      // Arrange
      const { world, ship } = launched(
        buildStationPatrolShip(hull, RECORDS, LAVE, halfDraws(), 0, NO_ENTITY),
      );

      // Act
      const rule = crewRuleOf(world, ship, SHIP_KINDS);

      // Assert
      expect(rule).toEqual({ role: "police", origin: HOME });
    },
  );

  it("should cast the crew of a clean mother's escorts as hunters from their home system", () => {
    // Arrange
    const { world, escorts } = convoy();

    // Act
    const rules = escorts.map((ship) => crewRuleOf(world, ship, SHIP_KINDS));

    // Assert
    expect(escorts.length).toBeGreaterThan(0);
    expect(rules).toEqual(
      escorts.map(() => ({ role: "hunter", origin: HOME })),
    );
  });

  it("should cast the crew of a wanted mother's escorts as pirates from their home system", () => {
    // Arrange
    const { world, mother, escorts } = convoy();
    mother.bounty = 40;

    // Act
    const rules = escorts.map((ship) => crewRuleOf(world, ship, SHIP_KINDS));

    // Assert
    expect(rules).toEqual(
      escorts.map(() => ({ role: "pirate", origin: HOME })),
    );
  });

  it("should go by an escort's own bounty once its mother is destroyed", () => {
    // Arrange: a wanted mother, gone, with one wanted escort among the clean.
    const { world, mother, escorts } = convoy();
    mother.bounty = 40;
    mother.dead = true;
    const [wanted, ...clean] = escorts;
    if (wanted === undefined) throw new Error("no escort");
    wanted.bounty = 5;

    // Act
    const rules = escorts.map((ship) => crewRuleOf(world, ship, SHIP_KINDS));

    // Assert
    expect(rules).toEqual([
      { role: "pirate", origin: HOME },
      ...clean.map(() => ({ role: "hunter", origin: HOME })),
    ]);
  });

  it("should cast a ship of the witchpoint role that is on no tree as an interceptor with a drawn origin", () => {
    // Arrange: the role alone, with no tree on its AI record.
    const { world, trader } = fight({ role: "police-witchpoint-patrol" });

    // Act
    const rule = crewRuleOf(world, trader, SHIP_KINDS);

    // Assert
    expect(rule).toEqual({ role: "interceptor", origin: DRAWN });
  });

  it("should read a hull that lists both police and interceptor as police", () => {
    // Arrange: a lane patrol of Viper Interceptors whose kind lists both roles.
    const { world, ships } = populated(
      buildPolicePatrol(HIGH_TECH_FACTS, RECORDS, halfDraws()),
    );
    const kinds = SHIP_KINDS.map((shipKind) =>
      ships.some((ship) => ship.specKey === shipKind.specKey)
        ? { ...shipKind, roles: ["police", "interceptor"] }
        : shipKind,
    );

    // Act
    const rules = ships.map((ship) => crewRuleOf(world, ship, kinds));

    // Assert
    expect(ships.length).toBeGreaterThan(0);
    expect(rules).toEqual(ships.map(() => ({ role: "police", origin: DRAWN })));
  });

  it("should keep a launched lane interceptor patrol's crew as created once a member's role is rewritten to police", () => {
    // Arrange: a pack the repopulator launched keeps `interceptor` on every
    // member after the first (`police.ts`); `configurationAppointGroupLeader`
    // writes `police` on the member it appoints after the leader dies.
    const { world, ships } = launchedPack(
      buildPolicePatrol(HIGH_TECH_FACTS, RECORDS, halfDraws(), {
        arriving: false,
      }),
    );
    const followers = ships.slice(1);
    expect(followers.length).toBeGreaterThan(0);
    expect(followers.map((ship) => ship.role)).toEqual(
      followers.map(() => "interceptor"),
    );
    for (const ship of followers) ship.role = "police";

    // Act
    const rules = ships.map((ship) => crewRuleOf(world, ship, SHIP_KINDS));

    // Assert
    expect(rules).toEqual(
      ships.map(() => ({ role: "interceptor", origin: DRAWN })),
    );
  });

  it.each<PoliceCase>([
    {
      made: "a lane patrol of Vipers",
      build: () =>
        buildPolicePatrol(LAVE_FACTS, RECORDS, halfDraws(), {
          arriving: false,
        }),
      role: "police",
    },
    {
      made: "a lane patrol of Viper Interceptors",
      build: () =>
        buildPolicePatrol(HIGH_TECH_FACTS, RECORDS, halfDraws(), {
          arriving: false,
        }),
      role: "interceptor",
    },
    {
      made: "a witchpoint wing",
      build: () => buildInterceptors(LAVE_FACTS, RECORDS, halfDraws()),
      role: "interceptor",
    },
  ])(
    "should cast the crew of $made the repopulator launched as the $role it was created as, with a drawn origin, wingman or not",
    ({ build, role }) => {
      // Arrange
      const { world, ships } = launchedPack(build());
      const rulesBefore = ships.map((ship) =>
        crewRuleOf(world, ship, SHIP_KINDS),
      );
      for (const ship of ships.slice(1)) ship.role = "wingman";

      // Act
      const rulesAfter = ships.map((ship) =>
        crewRuleOf(world, ship, SHIP_KINDS),
      );

      // Assert
      const expected = ships.map(() => ({ role, origin: DRAWN }));
      expect(ships.length).toBeGreaterThan(1);
      expect(rulesBefore).toEqual(expected);
      expect(rulesAfter).toEqual(expected);
    },
  );

  it("should cast the crew of a wingman that flies no patrol as police from its home system", () => {
    // Arrange
    const { world, trader } = fight({ role: "wingman", homeSystem: LAVE });

    // Act
    const rule = crewRuleOf(world, trader, SHIP_KINDS);

    // Assert
    expect(rule).toEqual({ role: "police", origin: HOME });
  });

  it("should draw the origin of a crew whose ship has no home system", () => {
    // Arrange
    const { world, trader } = fight({ role: "wingman" });

    // Act
    const rule = crewRuleOf(world, trader, SHIP_KINDS);

    // Assert
    expect(rule).toEqual({ role: "police", origin: DRAWN });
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

  it("should give the capsule the witchpoint as its destination, not the point it was launched at", () => {
    // Oolite sets no `_destination` for a launched capsule (`ShipEntity.h:192`;
    // `launchPodWithCrew:`, `ShipEntity.m:2047-2072`), so it is the zero vector.
    // Arrange
    const scene = fight();
    const { world, trader, pirate } = scene;

    // Act
    strike(scene, tickWithRolls(scene, [true]), [hit(pirate, trader, 8)]);

    // Assert
    const capsule = onlyCapsule(world);
    expect(capsule.position).not.toEqual(vec(0, 0, 0));
    expect(capsule.nav.destination).toEqual(vec(0, 0, 0));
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

  it("should leave a pack it led without a leader through a step, a hash and a snapshot, so a pack member appoints a new one through its AI", () => {
    // Arrange: the trader leads a pack of two followers that are no escorts of
    // it (no owner), each flying the pirate tree. Oolite's pack is a group
    // apart from the leader's escort group, so `abandonShip`'s `setGroup:nil`
    // clears the leader before the removal (`ShipEntity.m:5978-5981`).
    const scene = fight();
    const { world, trader, pirate } = scene;
    const first = spawnShip(world, vec(300, 0, -3_000), {
      ai: createPriorityAi("pirate", 0),
    });
    const second = spawnShip(world, vec(600, 0, -3_000), {
      ai: createPriorityAi("pirate", 0),
    });
    world.groups = [{ id: trader.id, leader: trader.id }];
    for (const member of [trader, first, second]) member.groupId = trader.id;
    strike(scene, tickWithRolls(scene, [true]), [hit(pirate, trader, 8)]);

    // Act: a world step, a hash and a snapshot's text lie between the
    // abandonment and the first follower's run of the pirate tree's
    // preconfiguration (`oolite-priorityai.js:4747-4767`).
    stepWorld(world, scene.player, layout, DT, scene.registry, NPC);
    hashWorld(scene.player, world);
    const restored = throughSnapshotText(world);
    configurationAppointGroupLeader(contextOf(scene, restored, first.id));

    // Assert: the hulk left the pack; the removal moved the last member into
    // its place (`OOShipGroup.m:285`), so `group.ships[0]`, a ship with a
    // hyperspace motor, is the second follower.
    expect(restored.store.get(trader.id)?.groupId).toBe(NO_ENTITY);
    expect(restored.groups).toEqual([
      { id: trader.id, leader: second.id, memberOrder: [second.id, first.id] },
    ]);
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

  it("should give the capsule the crew its ship's rule casts", () => {
    // Arrange: a wingman's crew is police, from the ship's home system.
    const scene = fight({ role: "wingman", homeSystem: LAVE });
    const { world, trader, pirate } = scene;
    const tick = tickWithRolls(scene, [true]);

    // Act
    strike(scene, tick, [hit(pirate, trader, 8)]);

    // Assert
    expect(onlyCapsule(world).crew).toEqual(
      makeCrew(
        {
          worldSeed: WORLD_SEED,
          shipId: trader.id,
          tick,
          role: "police",
          bounty: TRADER_BOUNTY,
          origin: HOME,
        },
        CREW,
      ),
    );
  });

  it("should answer a failing roll exactly as without the ejection facts", () => {
    // Arrange
    const run = (options: StepOptions): { heard: Heard[]; hash: string } => {
      const scene = fight();
      const { world, trader, pirate } = scene;
      strike(
        scene,
        tickWithRolls(scene, [false]),
        [hit(pirate, trader, 8)],
        options,
      );
      return { heard: scene.heard, hash: hashWorld(scene.player, world) };
    };

    // Act
    const failed = run(EJECTION);
    const without = run(NO_EJECTION);

    // Assert
    expect(failed.heard).toHaveLength(2);
    expect(failed).toEqual(without);
  });

  it("should not report a second hit on the hulk as an attack or an offence", () => {
    // Arrange: a clean trader, the police in range, and two hits in one call
    // of which the first makes the trader abandon.
    const scene = fight({ bounty: 0 });
    const { world, trader, pirate, heard } = scene;
    const police = spawnShip(world, vec(0, 5_000, -3_000), POLICE);
    const tick = tickWithRolls(scene, [true, true]);

    // Act
    strike(scene, tick, [hit(pirate, trader, 1), hit(pirate, trader, 1)]);

    // Assert: the hulk is cargo to the law and has no AI to tell, and its
    // attacker is told of both hits.
    const capsule = onlyCapsule(world);
    expect(heard.filter((event) => event.to === police.id)).toEqual([
      { to: police.id, name: "offenceCommittedNearby", a: pirate.id },
    ]);
    expect(heard.filter((event) => event.to === trader.id)).toEqual([
      { to: trader.id, name: "shipAttacked", a: pirate.id },
      { to: trader.id, name: "shipLaunchedEscapePod", a: capsule.id },
    ]);
    expect(heard.filter((event) => event.to === pirate.id)).toEqual([
      { to: pirate.id, name: "shipAttackedOther", a: trader.id },
      { to: pirate.id, name: "shipAttackedOther", a: trader.id },
    ]);
  });

  it("should not launch a capsule out of a ship the hit destroys", () => {
    // Arrange
    const scene = fight();
    const { world, trader, pirate } = scene;

    // Act
    strike(scene, tickWithRolls(scene, [true]), [hit(pirate, trader, 1_000)]);

    // Assert
    expect(capsules(world)).toEqual([]);
    expect(world.store.get(trader.id)).toBeUndefined();
  });

  it("should leave the capsule flying when a later hit of the tick destroys the hulk", () => {
    // Arrange: a hit that makes the trader abandon, then one that kills.
    const scene = fight();
    const { world, trader, pirate } = scene;
    const tick = tickWithRolls(scene, [true]);

    // Act
    strike(scene, tick, [hit(pirate, trader, 1), hit(pirate, trader, 1_000)]);

    // Assert
    expect(world.store.get(trader.id)).toBeUndefined();
    expect(onlyCapsule(world)).toMatchObject({ dead: false, crew: {} });
  });

  it.each([
    { victim: "the player", id: PLAYER_ID },
    { victim: "the main station", id: MAIN_STATION_ID },
  ])("should never launch a capsule out of $victim", ({ id }) => {
    // Arrange
    const scene = fight();
    const { world, pirate } = scene;
    const shot: HitRecord = {
      kind: "laser",
      source: pirate.id,
      target: id,
      amount: 1,
      sourcePosition: pirate.position,
    };

    // Act: forty ticks, on ten of which a ship's roll would pass.
    for (const tick of TICKS_1_TO_40) strike(scene, tick, [shot]);

    // Assert
    expect(capsules(world)).toEqual([]);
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

/** A ship kind with only its pod chance, when it names one, set apart from the next. */
function kind(specKey: string, hasEscapePod?: number): AiShipKind {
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
    ...(hasEscapePod === undefined ? {} : { hasEscapePod }),
  };
}

/** Every Cobra trader carries a pod; no Mamba, Adder or Viper does. */
const KINDS: readonly AiShipKind[] = [
  kind("cobra3-trader", 1),
  kind("mamba", 0),
  kind("adder", 0),
  kind("viper", 0),
];

/** Every kind a case turns the trader into, each with a pod for certain. */
const EVERY_KIND_FITTED: readonly AiShipKind[] = [
  kind("cobra3-trader", 1),
  kind(DOPPELGANGER_SPEC_KEY, 1),
  kind(ESCAPE_CAPSULE_KEY, 1),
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
 * 12 credits unless `extra` says otherwise, and a Mamba pirate 3 km beside it.
 */
function fight(extra: Partial<SpawnInit> = {}): Fight {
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
    bounty: TRADER_BOUNTY,
    ...extra,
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

/** The AI context of the ship `id` in `world`, at the scene's tick. */
function contextOf(scene: Fight, world: World, id: EntityId): AiContext {
  const self = world.store.get(id);
  if (self === undefined || self.ai === null) {
    throw new Error("the ship has no AI");
  }
  const view = createWorldView(world, scene.player, layout, 0, undefined, NPC);
  return {
    self: id,
    view,
    ctl: createShipControl(world, id, scene.player.tick, view),
    ai: self.ai,
    random: () => 0.5,
  };
}

/** `world` restored from its snapshot's JSON text. */
function throughSnapshotText(world: World): World {
  const text: unknown = JSON.parse(JSON.stringify(snapshotWorld(world)));
  return restoreWorld(parseWorldSnapshot(text));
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

/** Lave, the system every populated ship of these cases is planned in. */
const LAVE = 7;

const DRAWN = { kind: "drawn" } as const;
const HOME = { kind: "home", system: LAVE } as const;

const RECORDS = committedPopulationRecords();
const LAVE_FACTS: SystemFacts = factsFromFixture(
  loadPopulationFixture("g0-s7-seed1"),
);

/**
 * A tech level (the plist value) at which the police callbacks ask for
 * interceptors: `9 + 0.5 * 6 < 13` (`oolite-populator.js:2055`).
 */
const HIGH_TECH_FACTS: SystemFacts = { ...LAVE_FACTS, techlevel: 13 };

/** The committed ship kinds and role-to-AI table, as the app's content has them. */
const { shipKinds: SHIP_KINDS, autoAiMap: AUTO_AI } = committedAi();

function committedAi(): NonNullable<
  ReturnType<typeof committedAiTrafficContent>["ai"]
> {
  const { ai } = committedAiTrafficContent();
  if (ai === undefined) throw new Error("no committed AI tables");
  return ai;
}

/** A police group as its builder plans it, and the role Oolite created it as. */
interface PoliceCase {
  readonly made: string;
  readonly build: () => readonly PlannedPopShip[];
  readonly role: string;
}

/** Draws of 0.5 everywhere, and a `% 11` of 10 for the escort rolls. */
function halfDraws(): PopulationDraws {
  return { next: () => 0.5, nextU32: () => 10 };
}

/** One ship the populator adds as `role`. */
function plannedShip(role: string): readonly PlannedPopShip[] {
  const draft = createPlannedShip(role, RECORDS, LAVE, halfDraws());
  if (draft === undefined) throw new Error(`no record for ${role}`);
  return finishShips([draft]);
}

/** Spawn one planned group as ordinary play does; its ships in id order. */
function populated(ships: GroupPlan["ships"]): {
  world: World;
  ships: readonly Entity[];
} {
  const world = createWorld(WORLD_SEED);
  const plan: GroupPlan = {
    ordinal: 0,
    groupIndex: 0,
    location: "LANE_WP",
    remotePack: false,
    system: LAVE,
    ships,
  };
  const result = spawnPlannedGroups(world, layout, [plan], RECORDS, {
    ai: AUTO_AI,
  });
  if (result.spawnedGroups !== 1) throw new Error("the group did not spawn");
  return { world, ships: world.store.live };
}

/** The ship of one station launch, in a world of its own. */
function launched(spawn: StationLaunchSpawn | undefined): {
  world: World;
  ship: Entity;
} {
  if (spawn === undefined) throw new Error("the launch built no ship");
  const world = createWorld(WORLD_SEED);
  const result = spawnEntity(world, spawn.init, 0);
  if (!result.ok) throw new Error(`launch refused: ${result.reason}`);
  return { world, ship: result.entity };
}

/** The ships of one pack the repopulator launches from the station, in plan order. */
function launchedPack(ships: GroupPlan["ships"]): {
  world: World;
  ships: readonly Entity[];
} {
  const world = createWorld(WORLD_SEED);
  const plan: GroupPlan = {
    ordinal: 0,
    groupIndex: 0,
    location: "STATION_AEGIS",
    remotePack: false,
    system: LAVE,
    ships,
  };
  const cargo = createRngState(1);
  const entities = ships.map((_, member) => {
    const spawn = buildTrafficLaunchShip(
      plan,
      member,
      { records: RECORDS, autoAi: AUTO_AI },
      cargo,
      0,
      { ownerId: NO_ENTITY, groupId: NO_ENTITY },
    );
    if (spawn === undefined) throw new Error("the launch built no ship");
    const result = spawnEntity(world, spawn.init, 0);
    if (!result.ok) throw new Error(`launch refused: ${result.reason}`);
    return result.entity;
  });
  return { world, ships: entities };
}

/**
 * An Anaconda courier and the escorts its set-up gives it (`setUpEscorts`),
 * the Anaconda the only trader hull so the pick is certain.
 */
function convoy(): { world: World; mother: Entity; escorts: Entity[] } {
  const records = RECORDS.filter(
    (record) =>
      record.key === "anaconda" ||
      !record.roles.some((token) => token.startsWith("trader")),
  );
  const draft = createPlannedShip("trader-courier", records, LAVE, halfDraws());
  if (draft === undefined) throw new Error("no courier record");
  const drafts = setUpEscorts(
    draft,
    records,
    0,
    halfDraws(),
    "trader-courier",
    LAVE,
  );
  const { world, ships } = populated(finishShips([draft, ...drafts]));
  const [mother, ...escorts] = ships;
  if (mother === undefined) throw new Error("no mother");
  return { world, mother, escorts };
}
