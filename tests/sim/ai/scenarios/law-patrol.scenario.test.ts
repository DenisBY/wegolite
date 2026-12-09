// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Police and hunters fly their trees in a stepped world (Phase 25, plan 25-10,
 * AI-04, AI-05).
 *
 * The world is the Node twin of a Lave session (`tests/helpers/ai-world.ts`),
 * stepped through `stepSim` with the options the sim driver passes. Lave is a
 * multi-government system (3), so the fine threshold is `50 - 3 * 6 = 32`
 * (`oolite-priorityai.js`, `fineThreshold`). The scenarios of plan 25-10 empty
 * the world and add their ships, the law ships through the AI builder; nothing
 * here commands one. Since plan 25-15 the populated police and light hunters
 * fly their trees too: the last two blocks meet them as ordinary play spawns
 * them, in Lave and in Riedquat (`g0-s46`, an anarchy, threshold 50). The legal
 * statuses are set before the first step, because nothing broadcasts an offence
 * before plan 25-11. The expected outcomes are Oolite's rules, not a run of
 * this port:
 *
 * - a police ship that does not lead its group offers itself to the leader as
 *   an escort, and a leader of the role `police` takes it though its record
 *   gives it no escorts (`oolite-policeAI.js:188-201`,
 *   `configurationEscortGroupLeader`; `ShipEntity.m:11949-11958`);
 * - an offender from 1 to the threshold is marked for fines and not attacked,
 *   the player like any other (`oolite-policeAI.js:96-102`,
 *   `conditionScannerContainsFineableOffender`, `behaviourFineCurrentTarget`);
 * - a ship over 50 is attacked by police and hunters alike
 *   (`conditionScannerContainsFugitive`);
 * - a hunter attacks an offender only over half the threshold
 *   (`conditionScannerContainsHuntableOffender`) and fines nobody;
 * - with nothing on the scanner a patrol flies from waypoint to waypoint
 *   (`oolite-policeAI.js:165-187`);
 * - a hunter that kills a pirate collects its cargo
 *   (`oolite-bountyHunterAI.js:106-108`, `behaviourCollectSalvage`), and
 *   an NPC's kill pays the player nothing (`collectBountyFor:` runs on the
 *   killer, `ShipEntity.m:8338-8344`).
 *
 * No world hash is pinned (D-19).
 */

import { describe, expect, it } from "vitest";

import { createPriorityAi } from "../../../../src/sim/ai/priority.js";
import { maxEscorts, readSlot } from "../../../../src/sim/ai/priority/state.js";
import type { TreeId } from "../../../../src/sim/ai/priority/trees.js";
import { TICKS_PER_SECOND } from "../../../../src/sim/ai/time.js";
import { add, identity, vec } from "../../../../src/sim/math.js";
import type { Vec3 } from "../../../../src/sim/math.js";
import type { Entity } from "../../../../src/sim/world/entity.js";
import { NO_ENTITY, PLAYER_ID } from "../../../../src/sim/world/ids.js";
import type { EntityId } from "../../../../src/sim/world/ids.js";
import { buildPolicePatrol } from "../../../../src/sim/world/population/police.js";
import { spawnPlannedGroups } from "../../../../src/sim/world/population/spawn.js";
import { POPULATOR_ENTRIES } from "../../../../src/sim/world/population/table.js";
import { isScanClass } from "../../../../src/sim/world/populate.js";
import { npcHoldCount } from "../../../../src/sim/world/npc-hold.js";
import { killEntity, spawnEntity } from "../../../../src/sim/world/world.js";
import type { World } from "../../../../src/sim/world/world.js";
import {
  aiWorldTwin,
  distanceBetween,
  placePlayerNear,
  runTwin,
  treeOf,
} from "../../../helpers/ai-world.js";
import type { AiWorldTwin, RunLog } from "../../../helpers/ai-world.js";
import {
  committedPopulationRecords,
  factsFromFixture,
  loadPopulationFixture,
} from "../../../helpers/population-fixtures.js";

/** Lave's system index. */
const LAVE = 7;

/** Empty space on the lane from the witchpoint, far from every body and buoy. */
const ON_THE_LANE = vec(0, 0, -150_000);

/** A ship the police of Lave fine, and one at half the threshold of 32. */
const SMALL_OFFENCE = 12;
const HALF_THRESHOLD = 16;

/** A ship wanted in every system (over 50). */
const FUGITIVE = 60;

/** The player's status: an offence the police saw (`bounty | 7`). */
const PLAYER_STATUS = 7;

/** Where the others wait until a scenario brings them in: beyond every scanner. */
const FAR_METRES = 90_000;

/** Inside the scanner range of 25.6 km. */
const NEAR_METRES = 7_000;

/** The farthest an escort in formation may be from its leader (`escort.scenario`). */
const FORMATION_REACH_METRES = 1_500;

/** Two simulated minutes: the bound of every wait here. */
const BOUND_TICKS = 2 * 60 * TICKS_PER_SECOND;

/** How long a hunter has to leave an offender alone. */
const WATCH_TICKS = 60 * TICKS_PER_SECOND;

/** The empty-scanner patrol: ten simulated minutes, one at a time. */
const MINUTE_TICKS = 60 * TICKS_PER_SECOND;
const PATROL_MINUTES = 10;

/** A patrolling Viper covers at least this much of each minute's 19 km. */
const MINUTE_METRES = 5_000;

const SCENARIO_TIMEOUT_MS = 120_000;

/** Plan 25-15: where the player rests from a populated patrol's leader. */
const PATROL_METRES = 15_000;

/** A player wanted in every system (over 50). */
const WANTED_PLAYER = 64;

/** The committed population records, as the populator reads them. */
const POPULATION_RECORDS = committedPopulationRecords();

/** Riedquat, an anarchy: the fine threshold is `50 - 0 * 6 = 50`. */
const RIEDQUAT = "g0-s46";

/**
 * The Riedquat epoch of the hunter scenarios. Seed search (scratch run, plan
 * 25-15): epochs 1 to 12, keeping the first light hunter pack and the pirate
 * of the largest cargo with a bounty over 25; epochs 6, 8 and 10 end in a kill
 * by a hunter and a pod in a hunter's hold within two minutes, epoch 10 the
 * soonest (the python-blackdog 160, bounty 66, dies at tick 2895 and its pod
 * is in hunter 108's or 109's hold at tick 4079); epochs 1, 4 and 12 have no
 * kill in 12 minutes, epoch 2 one after 6 minutes and epoch 3 no such pirate.
 */
const ANARCHY_EPOCH = 10;

/** The window of the kill and the collection. */
const ANARCHY_TICKS = 2 * MINUTE_TICKS;

/** The bounty a kept pirate must exceed: over half the anarchy threshold. */
const PIRATE_BOUNTY = 25;

/** A player a hunter hunts in an anarchy: over 25, half the threshold. */
const HUNTABLE_IN_ANARCHY = 40;

describe("a police patrol in a stepped world (AI-04)", () => {
  it(
    "should form up on its leader, fine small offenders and the player, then attack a fugitive",
    () => {
      // Arrange: a leader with three wingmen, an offender and the player in
      // range, and a fugitive far away.
      const twin = emptyTwin();
      const patrol = policePatrol(twin, "police", "police", 4);
      const [leader, ...wingmen] = patrol;
      const offender = addShip(twin, "cobra3-trader", {
        position: add(leader.position, vec(0, NEAR_METRES, 0)),
        role: "trader",
        bounty: SMALL_OFFENCE,
      });
      const fugitive = addShip(twin, "cobra3-trader", {
        position: add(leader.position, vec(0, FAR_METRES, 0)),
        role: "pirate",
        bounty: FUGITIVE,
      });
      placePlayerNear(twin, leader.position, NEAR_METRES);
      twin.combat.standing.legalStatus = PLAYER_STATUS;
      const targeted = targetsOf(patrol);

      // Act: the police see the two small offenders, and form up.
      const calm = runTwin(twin, BOUND_TICKS, () => {
        targeted.note();
        return (
          offender.markedForFines &&
          twin.combat.markedForFines === true &&
          wingmen.every((ship) => inFormation(ship, leader))
        );
      });
      const formedUp = wingmen.map((ship) => ({
        leader: ship.ownerId,
        role: ship.role,
        near: inFormation(ship, leader),
      }));
      const attackedBefore = [...targeted.attacked()];

      // Act: the fugitive comes into range.
      fugitive.position = add(leader.position, vec(0, 0, NEAR_METRES));
      const hunt = runTwin(twin, BOUND_TICKS, () => {
        targeted.note();
        return targeted.attacked().has(fugitive.id);
      });

      // Assert
      expect(wingmen).toHaveLength(3);
      expect(formedUp).toEqual(
        wingmen.map(() => ({ leader: leader.id, role: "wingman", near: true })),
      );
      expect(new Set(wingmen.map((ship) => ship.steer.escortSlot)).size).toBe(
        3,
      );
      expect(offender.markedForFines).toBe(true);
      expect(twin.combat.markedForFines).toBe(true);
      expect(attackedBefore).toEqual([]);
      expect([...targeted.attacked()]).toEqual([fugitive.id]);
      // Nothing here raises a status, and the mark does not either.
      expect(twin.combat.standing.legalStatus).toBe(PLAYER_STATUS);
      expect(offender.bounty).toBe(SMALL_OFFENCE);
      expect(faults(calm, hunt)).toEqual([]);
    },
    SCENARIO_TIMEOUT_MS,
  );

  // The space lane's next stop is the planet or the witchpoint, farther than ten
  // minutes fly; the witchpoint square has a point every 22 km.
  it.each<{
    tree: TreeId;
    role: string;
    ships: number;
    at: Vec3;
    stops: number;
  }>([
    { tree: "police", role: "police", ships: 4, at: ON_THE_LANE, stops: 1 },
    {
      tree: "police-witchpoint-patrol",
      role: "police-witchpoint-patrol",
      ships: 3,
      at: vec(0, 8_000, 0),
      stops: 4,
    },
  ])(
    "should keep the $tree patrol on its waypoints for ten minutes with an empty scanner",
    ({ tree, role, ships, at, stops }) => {
      // Arrange
      const twin = emptyTwin();
      const patrol = policePatrol(twin, tree, role, ships, at);
      const [leader] = patrol;
      placePlayerNear(twin, leader.position, FAR_METRES);
      const logs: RunLog[] = [];
      const flown: number[] = [];
      const destinations = new Set<string>();

      // Act
      for (let minute = 0; minute < PATROL_MINUTES; minute += 1) {
        let metres = 0;
        let last = leader.position;
        logs.push(
          runTwin(twin, MINUTE_TICKS, () => {
            metres += distanceBetween(leader.position, last);
            last = leader.position;
            const waypoint = readSlot(aiOf(leader).params, "wpcur");
            if (waypoint !== null) destinations.add(JSON.stringify(waypoint));
            return false;
          }),
        );
        flown.push(metres);
      }

      // Assert
      expect(faults(...logs)).toEqual([]);
      expect(flown).toHaveLength(PATROL_MINUTES);
      expect(Math.min(...flown)).toBeGreaterThan(MINUTE_METRES);
      expect(destinations.size).toBeGreaterThanOrEqual(stops);
      for (const ship of patrol) {
        expect(ship.dead).toBe(false);
        expect(ship.ai).not.toBeNull();
        expect(ship.nav.targetId).toBe(NO_ENTITY);
        expect(distanceBetween(ship.position, leader.position)).toBeLessThan(
          25_600,
        );
      }
    },
    SCENARIO_TIMEOUT_MS,
  );
});

describe("a lone hunter in a stepped world (AI-05)", () => {
  it(
    "should leave an offender at half the threshold alone and attack a fugitive",
    () => {
      // Arrange
      const twin = emptyTwin();
      const hunter = addShip(twin, "gecko", {
        position: ON_THE_LANE,
        role: "hunter",
        tree: "hunter",
      });
      const offender = addShip(twin, "cobra3-trader", {
        position: add(hunter.position, vec(0, NEAR_METRES, 0)),
        role: "trader",
        bounty: HALF_THRESHOLD,
      });
      const fugitive = addShip(twin, "cobra3-trader", {
        position: add(hunter.position, vec(0, FAR_METRES, 0)),
        role: "pirate",
        bounty: FUGITIVE,
      });
      placePlayerNear(twin, hunter.position, FAR_METRES);
      const targeted = targetsOf([hunter]);

      // Act: a minute with the offender beside it, wherever the hunter flies.
      const watch = runTwin(twin, WATCH_TICKS, () => {
        targeted.note();
        offender.position = add(hunter.position, vec(0, NEAR_METRES, 0));
        return false;
      });
      const beforeTheFugitive = [...targeted.seen()];

      // Act: the fugitive comes into range.
      fugitive.position = add(hunter.position, vec(NEAR_METRES, 0, 0));
      const hunt = runTwin(twin, BOUND_TICKS, () => {
        targeted.note();
        return targeted.attacked().has(fugitive.id);
      });

      // Assert
      expect(beforeTheFugitive).toEqual([]);
      expect([...targeted.attacked()]).toEqual([fugitive.id]);
      expect(offender.markedForFines).toBe(false);
      expect(faults(watch, hunt)).toEqual([]);
    },
    SCENARIO_TIMEOUT_MS,
  );
});

describe("police in a populated system (plan 25-15, AI-05)", () => {
  it(
    "should target, light up for and fire at a fugitive player within a minute",
    () => {
      // Arrange: Lave as ordinary play populates it, the player resting 15 km
      // from the space-lane patrol's leader with a status over 50.
      const twin = aiWorldTwin();
      const patrol = spaceLanePatrol(twin.world);
      const [leader] = patrol;
      placePlayerNear(twin, leader.position, PATROL_METRES);
      twin.combat.standing.legalStatus = WANTED_PLAYER;

      // Act
      let attacker: Entity | undefined;
      const log = runTwin(twin, MINUTE_TICKS, (run) => {
        attacker = patrol.find(
          (ship) =>
            !ship.dead &&
            ship.nav.targetId === PLAYER_ID &&
            ship.lightsActive === true &&
            run.events.some(
              (event) =>
                event.kind === "laserFired" &&
                !event.playerShot &&
                event.shooter === ship.id,
            ),
        );
        return attacker !== undefined;
      });

      // Assert
      expect(patrol.map(treeOf)).toEqual(patrol.map(() => "police"));
      expect(attacker).toBeDefined();
      expect(log.ticks).toBeLessThan(MINUTE_TICKS);
      expect(faults(log)).toEqual([]);
    },
    SCENARIO_TIMEOUT_MS,
  );

  it(
    "should leave a clean player alone",
    () => {
      // Arrange
      const twin = aiWorldTwin();
      const patrol = spaceLanePatrol(twin.world);
      const [leader] = patrol;
      placePlayerNear(twin, leader.position, PATROL_METRES);
      twin.combat.standing.legalStatus = 0;
      const police = twin.world.store.live.filter(
        (ship) => ship.scanClass === "CLASS_POLICE",
      );

      // Act
      const targeted = new Set<EntityId>();
      const log = runTwin(twin, 2 * MINUTE_TICKS, () => {
        for (const ship of police) {
          if (ship.nav.targetId === PLAYER_ID) targeted.add(ship.id);
        }
        return false;
      });

      // Assert: the police fly their trees, and none ever targets the player.
      expect(police.length).toBeGreaterThan(0);
      expect(police.map(treeOf)).not.toContain(null);
      expect([...targeted]).toEqual([]);
      expect(faults(log)).toEqual([]);
    },
    SCENARIO_TIMEOUT_MS,
  );

  it(
    "should give an interceptor patrol a police leader its members join as wingmen",
    () => {
      // Arrange: an interceptor patrol planned and spawned as the populator
      // plans and spawns it, at a tech level of 13 (`9 + 0.5 * 6 < 13`).
      const twin = emptyTwin();
      const facts = factsFromFixture(loadPopulationFixture("g0-s7-seed1"));
      const ships = buildPolicePatrol(
        { ...facts, techlevel: 13 },
        POPULATION_RECORDS,
        { next: () => 0.5, nextU32: () => 10 },
      );
      const table = twin.content.ai?.autoAiMap;
      if (table === undefined) throw new Error("no committed AI table");
      const firstId = twin.world.store.nextId;
      spawnPlannedGroups(
        twin.world,
        twin.layout,
        [
          {
            ordinal: POPULATOR_ENTRIES.findIndex(
              (entry) => entry.builder === "policePatrol",
            ),
            groupIndex: 0,
            location: "LANE_WP",
            remotePack: false,
            system: LAVE,
            ships,
          },
        ],
        POPULATION_RECORDS,
        { ai: table, tick: twin.state.tick },
      );
      const patrol = twin.world.store.live.filter((ship) => ship.id >= firstId);
      const [leader, ...wingmen] = patrol;
      if (leader === undefined) throw new Error("no patrol spawned");
      placePlayerNear(twin, leader.position, FAR_METRES);

      // Act
      const log = runTwin(twin, BOUND_TICKS, () =>
        wingmen.every(
          (ship) => ship.role === "wingman" && inFormation(ship, leader),
        ),
      );

      // Assert
      expect(patrol.map((ship) => ship.specKey)).toEqual(
        ships.map(() => "viper-interceptor"),
      );
      expect(patrol).toHaveLength(ships.length);
      expect(leader.role).toBe("police");
      expect(wingmen.length).toBeGreaterThan(0);
      expect(
        wingmen.map((ship) => ({ owner: ship.ownerId, role: ship.role })),
      ).toEqual(wingmen.map(() => ({ owner: leader.id, role: "wingman" })));
      expect(maxEscorts(aiOf(leader))).toBe(16);
      expect(faults(log)).toEqual([]);
    },
    SCENARIO_TIMEOUT_MS,
  );

  it(
    "should keep every police ship's accuracy from 0 to 5 through its first evaluations",
    () => {
      // Arrange
      const twin = aiWorldTwin();
      const police = twin.world.store.live.filter(
        (ship) => ship.scanClass === "CLASS_POLICE",
      );
      placePlayerNear(twin, police[0]?.position ?? ON_THE_LANE, FAR_METRES);

      // Act
      const log = runTwin(twin, WATCH_TICKS, () => false);

      // Assert: police draws fold to 0..5 (`ShipEntity.m:665-672`) and the
      // spawn writes them (Phase 22), so the threat's pilot term reads a drawn
      // value, not the stand-in mean, before and after the trees run.
      expect(police.length).toBeGreaterThan(0);
      expect(
        police.filter(
          (ship) => !(ship.steer.accuracy >= 0 && ship.steer.accuracy <= 5),
        ),
      ).toEqual([]);
      expect(faults(log)).toEqual([]);
    },
    SCENARIO_TIMEOUT_MS,
  );
});

describe("light hunters in a populated anarchy (plan 25-15, AI-05)", () => {
  it(
    "should kill a pirate with a bounty and scoop a pod of it, with no credit for the player",
    () => {
      // Arrange: Riedquat's first hunter pack and its richest pirate, alone.
      const scene = anarchyScene(true);
      const { twin, hunters, pirate } = scene;
      if (pirate === undefined) throw new Error("no pirate kept");
      placePlayerNear(twin, scene.leader.position, FAR_METRES);
      const held = hunters.map((ship) => npcHoldCount(ship));

      // Act
      let killer: EntityId = NO_ENTITY;
      let podsBeforeTheKill = -1;
      const log = runTwin(twin, ANARCHY_TICKS, (run) => {
        for (const event of run.events) {
          if (event.kind === "shipDestroyed" && event.id === pirate.id) {
            killer = event.killer;
          }
        }
        if (killer === NO_ENTITY) podsBeforeTheKill = podCount(twin.world);
        return (
          killer !== NO_ENTITY &&
          hunters.some((ship, i) => npcHoldCount(ship) > (held[i] ?? 0))
        );
      });

      // Assert
      expect(hunters.map(treeOf)).toEqual(hunters.map(() => "hunter"));
      expect(pirate.bounty).toBeGreaterThan(0);
      expect(hunters.map((ship) => ship.id)).toContain(killer);
      expect(podsBeforeTheKill).toBe(0);
      expect(log.ticks).toBeLessThan(ANARCHY_TICKS);
      expect(log.events.filter((e) => e.kind === "killRewarded")).toEqual([]);
      expect(twin.combat.standing.kills).toBe(0);
      expect(faults(log)).toEqual([]);
    },
    SCENARIO_TIMEOUT_MS,
  );

  it.each<{ status: number; attacked: boolean }>([
    { status: HUNTABLE_IN_ANARCHY, attacked: true },
    { status: 0, attacked: false },
  ])(
    "should attack a player of status $status: $attacked",
    ({ status, attacked }) => {
      // Arrange: the hunter pack alone, the player resting beside it.
      const { twin, hunters, leader } = anarchyScene(false);
      placePlayerNear(twin, leader.position, PATROL_METRES);
      twin.combat.standing.legalStatus = status;
      const targeted = targetsOf(hunters);

      // Act
      const log = runTwin(twin, BOUND_TICKS, () => {
        targeted.note();
        return targeted.attacked().has(PLAYER_ID);
      });

      // Assert
      expect(targeted.attacked().has(PLAYER_ID)).toBe(attacked);
      expect(faults(log)).toEqual([]);
    },
    SCENARIO_TIMEOUT_MS,
  );
});

// Helpers

/**
 * Riedquat (`g0-s46`, an anarchy) at lifecycle epoch `ANARCHY_EPOCH` with only
 * its first light hunter pack, and with `keepPirate` also its pirate of the
 * largest cargo whose bounty is over 25, 7 km above the pack's leader; every
 * other ship is removed without debris before the first step.
 */
function anarchyScene(keepPirate: boolean): {
  twin: AiWorldTwin;
  leader: Entity;
  hunters: Entity[];
  pirate: Entity | undefined;
} {
  let pirate: Entity | undefined;
  const twin = aiWorldTwin({
    systemId: RIEDQUAT,
    epoch: ANARCHY_EPOCH,
    arrange: (world) => {
      const leader = world.store.live.find(
        (ship) => ship.role === "hunter" && ship.groupId === ship.id,
      );
      if (leader === undefined) throw new Error("no light hunter pack");
      pirate = keepPirate
        ? world.store.live
            .filter(
              (ship) =>
                ship.role.startsWith("pirate") &&
                ship.bounty > PIRATE_BOUNTY &&
                ship.cargo > 0,
            )
            .sort((a, b) => b.cargo - a.cargo)[0]
        : undefined;
      if (keepPirate && pirate === undefined) throw new Error("no pirate");
      for (const ship of [...world.store.live]) {
        if (ship.groupId === leader.groupId || ship === pirate) continue;
        killEntity(world, ship.id);
      }
      if (pirate !== undefined) {
        pirate.position = add(leader.position, vec(0, NEAR_METRES, 0));
      }
    },
  });
  const hunters = twin.world.store.live.filter(
    (ship) => ship.role === "hunter",
  );
  const [leader] = hunters;
  if (leader === undefined) throw new Error("no hunter kept");
  return { twin, leader, hunters, pirate };
}

/** The cargo pods floating in `world`. */
function podCount(world: World): number {
  return world.store.live.filter((ship) => ship.scanClass === "CLASS_CARGO")
    .length;
}

/**
 * The space-lane patrol of a populated world: the ships of the lowest-id
 * group whose leader is a police ship that founded it (the station patrol's
 * group is the station's), leader first.
 */
function spaceLanePatrol(world: World): [Entity, ...Entity[]] {
  for (const group of world.groups) {
    const leader = world.store.get(group.leader);
    if (leader?.scanClass !== "CLASS_POLICE" || group.id !== leader.id) {
      continue;
    }
    const members = world.store.live.filter(
      (ship) => ship.groupId === group.id && ship.id !== leader.id,
    );
    return [leader, ...members];
  }
  throw new Error("the populated world has no space-lane patrol");
}

/** The Lave twin after the launch, with every populated ship gone. */
function emptyTwin(): AiWorldTwin {
  return aiWorldTwin({
    arrange: (world: World) => {
      for (const entity of [...world.store.live]) killEntity(world, entity.id);
    },
  });
}

interface ShipFacts {
  readonly position: Vec3;
  readonly role: string;
  readonly bounty?: number;
  /** The priority tree; without one the ship is inert. */
  readonly tree?: TreeId;
  readonly groupId?: EntityId;
}

/** Spawn a ship of the committed record `key`, as the populator does. */
function addShip(twin: AiWorldTwin, key: string, facts: ShipFacts): Entity {
  const record = twin.content.records.find((entry) => entry.key === key);
  if (record === undefined || !isScanClass(record.scanClass)) {
    throw new Error(`no record ${key} with a known scan class`);
  }
  const result = spawnEntity(
    twin.world,
    {
      kind: "ship",
      specKey: record.key,
      scanClass: record.scanClass,
      position: facts.position,
      orientation: identity(),
      radius: record.radius,
      speed: 0,
      ai:
        facts.tree === undefined
          ? null
          : createPriorityAi(facts.tree, twin.state.tick),
      maxEnergy: record.maxEnergy,
      energyRechargeRate: record.energyRechargeRate,
      role: facts.role,
      bounty: facts.bounty ?? 0,
      groupId: facts.groupId ?? NO_ENTITY,
      fuel: 70,
      homeSystem: LAVE,
      destinationSystem: LAVE,
    },
    twin.state.tick,
  );
  if (!result.ok) throw new Error(`the ship was refused: ${result.reason}`);
  return result.entity;
}

/**
 * `count` Vipers of one group, 2 km apart, the first its leader: the shape
 * `_addPolicePatrol` and `_addInterceptors` give a patrol, none an escort yet.
 */
function policePatrol(
  twin: AiWorldTwin,
  tree: TreeId,
  role: string,
  count: number,
  at: Vec3 = ON_THE_LANE,
): [Entity, ...Entity[]] {
  const { world } = twin;
  const id = world.store.nextId;
  world.groups = [...world.groups, { id, leader: id }];
  const member = (index: number): Entity =>
    addShip(twin, "viper", {
      position: add(at, vec(index * 2_000, 0, 0)),
      role,
      tree,
      groupId: id,
    });
  const leader = member(0);
  return [
    leader,
    ...Array.from({ length: count - 1 }, (_, index) => member(index + 1)),
  ];
}

/** The AI component of `ship`. */
function aiOf(ship: Entity) {
  if (ship.ai === null) throw new Error("the ship has lost its AI");
  return ship.ai;
}

/** Whether `ship` is `leader`'s escort and holds its place beside it. */
function inFormation(ship: Entity, leader: Entity): boolean {
  return (
    ship.ownerId === leader.id &&
    distanceBetween(ship.position, leader.position) < FORMATION_REACH_METRES
  );
}

/** The ships `hunters` had as a target, and the ones they flew an attack at. */
function targetsOf(hunters: readonly Entity[]) {
  const seen = new Set<EntityId>();
  const attacked = new Set<EntityId>();
  return {
    note(): void {
      for (const { nav } of hunters) {
        if (nav.targetId === NO_ENTITY) continue;
        seen.add(nav.targetId);
        if (nav.behaviour.startsWith("ATTACK")) attacked.add(nav.targetId);
      }
    },
    seen: (): ReadonlySet<EntityId> => seen,
    attacked: (): ReadonlySet<EntityId> => attacked,
  };
}

/** The AI faults of the runs. */
function faults(...logs: readonly RunLog[]) {
  return logs.flatMap((log) =>
    log.events.filter((event) => event.kind === "aiFaulted"),
  );
}
