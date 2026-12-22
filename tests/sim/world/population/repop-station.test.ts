// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The repopulator's outgoing traffic through the main station's launch queue
 * (Phase 26, plan 26-09, WORLD-19 criterion 1, D-01).
 *
 * The rules are Oolite's: `launchIndependentShip` (`StationEntity.m:
 * 1225-1295`) queues the ship without priority, so at the back
 * (`DockEntity.m:785-802`), and its escorts behind it, because it is docked
 * while they are set up (`ShipEntity.m:1751-1752`); the dock then releases one
 * ship at a time, 6 s apart (`DockEntity.m:846`).
 */

import { describe, expect, it } from "vitest";

import { AI_REGISTRY } from "../../../../src/sim/ai/registry.js";
import type {
  HitReaction,
  HitRecord,
} from "../../../../src/sim/combat/ledger.js";
import { resolveShots } from "../../../../src/sim/combat/step.js";
import { marketSeedForSystem } from "../../../../src/sim/economy/market.js";
import type { SimEvent } from "../../../../src/sim/events.js";
import { ZERO_INTENT } from "../../../../src/sim/flight/controller.js";
import type { FlightState } from "../../../../src/sim/flight/state.js";
import {
  add,
  identity,
  quatFromUnitVectors,
  vec,
} from "../../../../src/sim/math.js";
import type { RepopulationFacts } from "../../../../src/sim/npc/stats.js";
import { worldSeedFor } from "../../../../src/sim/rng.js";
import { npcStepFactsFor, stepSim } from "../../../../src/sim/sim.js";
import { DT } from "../../../../src/sim/time.js";
import { shouldAbandon } from "../../../../src/sim/world/abandon.js";
import { dockingPortOf } from "../../../../src/sim/world/departure.js";
import type { DockingPort } from "../../../../src/sim/world/departure.js";
import type { Entity } from "../../../../src/sim/world/entity.js";
import { NO_ENTITY, PLAYER_ID } from "../../../../src/sim/world/ids.js";
import {
  LAUNCH_DELAY_TICKS,
  MAX_UINT32,
  MAX_WORLD_GROUPS,
  REPOPULATION_ENTITY_LIMIT,
} from "../../../../src/sim/world/limits.js";
import { setUpEscorts } from "../../../../src/sim/world/population/escorts.js";
import type { PlannedPopShip } from "../../../../src/sim/world/population/groups.js";
import { createPlannedShip } from "../../../../src/sim/world/population/kit.js";
import { planForGate } from "../../../../src/sim/world/population/repop-plans.js";
import { repopDraws } from "../../../../src/sim/world/population/repop-streams.js";
import { buildFreighter } from "../../../../src/sim/world/population/traders.js";
import {
  parseWorldSnapshot,
  restoreWorld,
  snapshotWorld,
} from "../../../../src/sim/world/snapshot.js";
import { releasePending } from "../../../../src/sim/world/station-launch.js";
import {
  commitWorld,
  createWorld,
  killEntity,
  spawnEntity,
} from "../../../../src/sim/world/world.js";
import type {
  StationPending,
  StationTrafficLaunch,
  World,
} from "../../../../src/sim/world/world.js";
import { aiWorldTwin } from "../../../helpers/ai-world.js";
import type { AiWorldTwin } from "../../../helpers/ai-world.js";
import { laveFixture } from "../../../helpers/lave.js";
import { factsForcing, fireOnce, forced } from "../../../helpers/repop-fire.js";
import type { Forced } from "../../../helpers/repop-fire.js";

const { system } = laveFixture();

/** The world of the plans no launch is made of. */
const SEED = 0x1234abcd;

/** The outgoing gates whose place is the station. */
const FREIGHTERS: Forced = { outgoing: ["traderFreighters"] };
const FREIGHTER_GATE = 15;
const COURIER_GATE = 16;
const SMUGGLER_GATE = 17;
const HUNTERS: Forced = { outgoing: ["hunterLightPacks"] };
const HUNTER_GATE = 23;
const POLICE_GATE = 27;

/** A wormhole gate: the incoming light pirate packs. */
const PIRATE_GATE = 3;

/** The longest a queue of a few ships takes to leave, in ticks: 3 minutes. */
const QUEUE_TICKS = 3 * 60 * 120;

/**
 * The snapshot test's limit: it flies the queue three times, two seconds alone
 * and 13 to 15 in a full run with coverage, against the default 15.
 */
const SNAPSHOT_TIMEOUT_MS = 60_000;

describe("the station's queue of a repopulated freighter", () => {
  it("should get the freighter and then each of her escorts at its back, behind a police launch", () => {
    // Arrange
    const { seed, ships } = escortedFreighter();
    const world = createWorld(seed);
    world.station.pending = [queuedPolice()];

    // Act
    const gates = fireOnce(world, factsForcing(FREIGHTERS));

    // Assert
    expect(gates).toEqual([{ gate: FREIGHTER_GATE, outcome: "created" }]);
    expect(world.station.pending).toEqual([
      queuedPolice(),
      ...entriesOf(ships, 1, FREIGHTER_GATE),
    ]);
    expect(world.store.live).toEqual([]);
    expect(world.station.launched).toBe(0);
  });

  it("should take a freighter whose escorts fill the world to exactly the entity ceiling", () => {
    // Arrange
    const { seed, ships } = escortedFreighter();
    const world = createWorld(seed);
    addShips(world, REPOPULATION_ENTITY_LIMIT - ships.length);

    // Act
    const gates = fireOnce(world, factsForcing(FREIGHTERS));

    // Assert
    expect(gates).toEqual([{ gate: FREIGHTER_GATE, outcome: "created" }]);
    expect(world.station.pending).toHaveLength(ships.length);
  });

  it("should take nothing of a freighter whose escorts would cross the entity ceiling", () => {
    // Arrange
    const { seed, ships } = escortedFreighter();
    const world = createWorld(seed);
    addShips(world, REPOPULATION_ENTITY_LIMIT - ships.length + 1);

    // Act
    const gates = fireOnce(world, factsForcing(FREIGHTERS));

    // Assert
    expect(gates).toEqual([
      { gate: FREIGHTER_GATE, outcome: "ceiling-skipped" },
    ]);
    expect(world.station.pending).toBeUndefined();
  });
});

describe("the station's queue of a repopulated group", () => {
  it.each([
    [FREIGHTER_GATE, "traderFreighters", "trader"],
    [COURIER_GATE, "traderCouriers", "trader-courier"],
    [SMUGGLER_GATE, "traderSmugglers", "trader-smuggler"],
    [HUNTER_GATE, "hunterLightPacks", "hunter"],
    [POLICE_GATE, "policePacks", "police"],
    [28, "policeInterceptors", "police-witchpoint-patrol"],
  ] as const)(
    "should get every ship of gate %i (%s), a %s first, at its back",
    (gate, key, role) => {
      // Arrange
      const world = createWorld(SEED);
      const waiting = [queuedPolice(), queuedTraffic(0)];
      world.station.pending = [...waiting];
      const facts = factsForcing({ outgoing: [key] });

      // Act
      const gates = fireOnce(world, facts);

      // Assert
      const ships = planForGate(facts, SEED, 1, gate)?.ships ?? [];
      expect(gates).toEqual([{ gate, outcome: "created" }]);
      expect(ships[0]?.primaryRole).toBe(role);
      expect(world.station.pending).toEqual([
        ...waiting,
        ...entriesOf(ships, 1, gate),
      ]);
      expect(world.store.live).toEqual([]);
      expect(world.station.launched).toBe(0);
    },
  );

  it("should take a group that brings the waiting traffic to 16 launches", () => {
    // Arrange
    const { seed, ships } = escortedFreighter();
    const world = createWorld(seed);
    const waiting = waitingTraffic(16 - ships.length);
    world.station.pending = [queuedPolice(), ...waiting];

    // Act
    const gates = fireOnce(world, factsForcing(FREIGHTERS));

    // Assert
    expect(gates).toEqual([{ gate: FREIGHTER_GATE, outcome: "created" }]);
    expect(world.station.pending).toHaveLength(17);
  });

  it.each([
    ["is full", () => 16],
    ["has a place too few", (size: number) => 16 - size + 1],
  ])(
    "should take nothing of a group, and report it queue-full, when it %s",
    (_name, waitingFor) => {
      // Arrange
      const { seed, ships } = escortedFreighter();
      const world = createWorld(seed);
      const waiting = waitingTraffic(waitingFor(ships.length));
      world.station.pending = [...waiting];

      // Act
      const gates = fireOnce(world, factsForcing(FREIGHTERS));

      // Assert
      expect(gates).toEqual([{ gate: FREIGHTER_GATE, outcome: "queue-full" }]);
      expect(world.station.pending).toEqual(waiting);
    },
  );
});

describe("a trader launched from the station (launchIndependentShip, StationEntity.m:1225-1295)", () => {
  it("should take the hull of a sunskim trader one time in ten", () => {
    // Arrange
    const facts = factsForcing({});
    const count = 2000;

    // Act
    const freighters = freightersOf(facts, count);

    // Assert: a 99 % interval of the binomial share.
    const share = freighters.filter(isSunskimmer).length / count;
    expect(Math.abs(share - 0.1)).toBeLessThan(
      2.576 * Math.sqrt((0.1 * 0.9) / count),
    );
  });

  it("should fly a sunskim trader's hull as a trader, with no escort, full fuel and the cargo of a trader", () => {
    // Arrange: no sunskim-trader hull has escort_roles, so a hull swapped
    // after the escorts were set up would keep the other hull's.
    const facts = factsForcing({});
    const keys = facts.records
      .filter(({ roles }) => roles.includes("sunskim-trader"))
      .map(({ key }) => key);

    // Act
    const groups = freightersOf(facts, 300);

    // Assert
    const swapped = groups.filter(isSunskimmer);
    expect(swapped.length).toBeGreaterThan(10);
    for (const ships of swapped) {
      expect(ships).toHaveLength(1);
      expect(keys).toContain(ships[0]?.recordKey);
      expect(ships[0]).toMatchObject({
        primaryRole: "trader",
        switchedAi: "oolite-traderAI.js",
        fuel: 70,
      });
      expect(["plentiful", "medical", "pirate"]).toContain(ships[0]?.cargoKind);
    }
  });

  it("should launch a sunskim trader's hull with a trader's AI", () => {
    // Arrange
    const twin = releaseTwin();
    const roll = rollOf(twin, FREIGHTER_GATE, isSunskimmer);
    queueOnly(twin, roll, FREIGHTER_GATE);

    // Act
    const ship = releaseNext(twin);

    // Assert
    expect(ship?.role).toBe("trader");
    expect(ship?.ai?.params["tree"]).toEqual(
      traderLaunchedFrom(twin).ai?.params["tree"],
    );
  });

  // Universe.m:2657-2665: `Ranrot() % 7 < government`, so in a corporate
  // state (7) every trader added in flight loses escorts.
  it("should keep the escorts an in-flight trader would lose to the government", () => {
    // Arrange
    const lave = factsForcing({});
    const facts = { ...lave, system: { ...lave.system, government: 7 } };
    const roll = firstRoll(
      (r) =>
        (planForGate(facts, SEED, r, FREIGHTER_GATE)?.ships.length ?? 0) > 1,
    );

    // Act
    const [, ...escorts] =
      planForGate(facts, SEED, roll, FREIGHTER_GATE)?.ships ?? [];

    // Assert
    expect(escorts.length).toBeGreaterThan(0);
    expect(escorts.map(({ recordKey }) => recordKey)).toEqual(
      escortsSetUp(facts, roll, ""),
    );
    expect(escortsSetUp(facts, roll, "trader")).toEqual([]);
  });

  // Were one of the roles without a hull, its gate would fall back to the
  // role `trader`, and a sunskim hull keep the fuel Wegolite never draws
  // (`Ranrot() & 31`, StationEntity.m:1264).
  it.each(["trader-courier", "trader-smuggler", "sunskim-trader"])(
    "should find a hull of the role %s in the shipped records",
    (role) => {
      expect(
        factsForcing({}).records.some(({ roles }) =>
          roles.some((token) => token.split("(")[0] === role),
        ),
      ).toBe(true);
    },
  );

  it("should have a trader's fuel and clean record before her escorts are set up, as no courier has", () => {
    // Arrange: every hull without fuel and with a record.
    const lave = factsForcing({});
    const facts = {
      ...lave,
      records: lave.records.map((record) => ({
        ...record,
        autoAi: 0,
        bounty: 50,
        fuel: 0,
      })),
    };
    const escorted = (gate: number): readonly PlannedPopShip[] => {
      const roll = firstRoll((r) => {
        const ships = planForGate(facts, SEED, r, gate)?.ships ?? [];
        return ships.length > 1 && ships[0]?.bounty === 0;
      });
      return planForGate(facts, SEED, roll, gate)?.ships ?? [];
    };

    // Act
    const [freighter, ...guards] = escorted(FREIGHTER_GATE);
    const [courier, ...courierGuards] = escorted(COURIER_GATE);

    // Assert: an offender's escorts are offenders too (ShipEntity.m:1728).
    expect(freighter?.fuel).toBe(70);
    expect(courier?.fuel).toBe(0);
    expect(guards.every(({ bounty }) => bounty === 0)).toBe(true);
    expect(courierGuards.every(({ bounty }) => bounty > 0)).toBe(true);
  });
});

describe("an interceptor pack launched from the station", () => {
  // `launchIndependentShip` gives the primary role back (StationEntity.m:1256)
  // that `newShipWithRole:` had made `police`; the group's first evaluation
  // then makes the first ship its leader, with the script's leader role.
  it("should have the primary role interceptor, but for the police leader", () => {
    // Arrange: a tech level above which the script always asks for them.
    const lave = factsForcing({});
    const facts = { ...lave, system: { ...lave.system, techlevel: 15.5 } };

    // Act
    const [leader, ...others] =
      planForGate(facts, SEED, 1, POLICE_GATE)?.ships ?? [];

    // Assert
    expect(leader?.primaryRole).toBe("police");
    expect(others.length).toBeGreaterThan(0);
    for (const ship of others) expect(ship.primaryRole).toBe("interceptor");
  });
});

describe("the groups of the station's launches", () => {
  it("should let a freighter without escorts lead a group of her own", () => {
    // Arrange
    const twin = releaseTwin();
    const roll = rollOf(twin, FREIGHTER_GATE, ({ length }) => length === 1);
    queueOnly(twin, roll, FREIGHTER_GATE);

    // Act
    const ship = releaseNext(twin);

    // Assert
    if (ship === undefined) throw new Error("no ship left");
    expect(ship.groupId).toBe(ship.id);
    expect(twin.world.groups).toEqual([{ id: ship.id, leader: ship.id }]);
  });

  it("should put a pack in one group, led by the first ship out, whose ships have no owner", () => {
    // Arrange
    const { twin, size } = queuedGroup(HUNTERS, HUNTER_GATE);

    // Act
    const launches = launchesOf(sessionOf(twin), QUEUE_TICKS);

    // Assert
    expect(launches).toHaveLength(size);
    const founder = launches[0]?.id ?? NO_ENTITY;
    for (const launch of launches) {
      expect(launch.role).toBe("hunter");
      expect(launch.groupId).toBe(founder);
      expect(launch.ownerId).toBe(NO_ENTITY);
    }
    expect(twin.world.groups).toEqual([
      { id: founder, leader: founder, addedAsGroup: true },
    ]);
    // Three minutes of play (QUEUE_TICKS): 2 to 4 s alone, past the 15 s
    // default when the whole suite shares the machine (Phase 32 waves 4 to 6).
  }, 60_000);

  it("should take a freighter the dock refuses out of the queue with her escorts and nothing else", () => {
    // Arrange
    const twin = releaseTwin();
    const roll = escortedRoll(twin);
    const entries = queueOnly(twin, roll, FREIGHTER_GATE);
    const others = [queuedTraffic(0), queuedPolice()];
    twin.world.station.pending = [...entries, ...others];
    twin.world.station.launched = 1;

    // Act
    const ship = releaseNext(twin, without(twin, shipsOf(twin, roll)[0]));

    // Assert
    expect(ship).toBeUndefined();
    expect(twin.world.station.pending).toEqual(others);
    expect(twin.world.station.launched).toBe(1);
  });

  it("should take an escort the dock refuses out of the queue alone", () => {
    // Arrange: two escorts of different hulls.
    const twin = releaseTwin();
    const roll = rollOf(
      twin,
      FREIGHTER_GATE,
      ([mother, first, second]) =>
        second !== undefined &&
        first?.recordKey !== second.recordKey &&
        first?.recordKey !== mother?.recordKey,
    );
    const entries = queueOnly(twin, roll, FREIGHTER_GATE);
    releaseNext(twin);

    // Act
    const ship = releaseNext(twin, without(twin, shipsOf(twin, roll)[1]));

    // Assert
    expect(ship).toBeUndefined();
    expect(membersOf(twin)).toEqual(
      entries.slice(2).map(({ member }) => member),
    );
  });

  it("should let the next ship of a pack found the group when the dock refuses the first", () => {
    // Arrange
    const twin = releaseTwin();
    const roll = rollOf(
      twin,
      HUNTER_GATE,
      ([first, second, third]) =>
        third !== undefined && first?.recordKey !== second?.recordKey,
    );
    const entries = queueOnly(twin, roll, HUNTER_GATE);

    // Act
    const refused = releaseNext(
      twin,
      without(twin, shipsOf(twin, roll, HUNTER_GATE)[0]),
    );
    const launched = releaseNext(twin);

    // Assert
    expect(refused).toBeUndefined();
    if (launched === undefined) throw new Error("no ship left");
    expect(launched.specKey).toBe(
      shipsOf(twin, roll, HUNTER_GATE)[1]?.recordKey,
    );
    expect(launched.groupId).toBe(launched.id);
    expect(twin.world.station.pending).toEqual(
      entries.slice(2).map((entry) => ({ ...entry, group: launched.id })),
    );
  });

  it("should found a pack's group anew when every ship of it that left is gone", () => {
    // Arrange
    const twin = releaseTwin();
    const roll = rollOf(twin, HUNTER_GATE, ({ length }) => length > 2);
    queueOnly(twin, roll, HUNTER_GATE);
    destroy(twin, releaseNext(twin));

    // Act
    const second = releaseNext(twin);
    const third = releaseNext(twin);

    // Assert
    if (second === undefined) throw new Error("no second ship left");
    expect(second.groupId).toBe(second.id);
    expect(third?.groupId).toBe(second.id);
    expect(twin.world.groups).toEqual([
      { id: second.id, leader: second.id, addedAsGroup: true },
    ]);
  });

  it("should launch an escort whose freighter is dead into the group without an owner", () => {
    // Arrange: one escort left before the freighter died.
    const twin = releaseTwin();
    queueOnly(twin, escortedRoll(twin), FREIGHTER_GATE);
    const mother = releaseNext(twin);
    releaseNext(twin);
    destroy(twin, mother);

    // Act
    const escort = releaseNext(twin);

    // Assert
    expect(escort?.groupId).toBe(mother?.id);
    expect(escort?.ownerId).toBe(NO_ENTITY);
  });

  it("should let the first escort found the group, owning no escort, when the freighter died alone", () => {
    // Arrange
    const twin = releaseTwin();
    queueOnly(twin, escortedRoll(twin), FREIGHTER_GATE);
    destroy(twin, releaseNext(twin));

    // Act
    const first = releaseNext(twin);
    const second = releaseNext(twin);

    // Assert
    if (first === undefined) throw new Error("no escort left");
    expect(first.groupId).toBe(first.id);
    expect(first.ownerId).toBe(NO_ENTITY);
    expect(second?.groupId).toBe(first.id);
    expect(second?.ownerId).toBe(NO_ENTITY);
    expect(twin.world.groups).toEqual([{ id: first.id, leader: first.id }]);
  });

  it("should launch the escorts still queued when their freighter abandoned her ship with no group and no owner", () => {
    // Arrange: the freighter left the dock, then abandoned her ship. In Oolite
    // her queued escorts were in her escort group with her as owner
    // (`setUpOneEscort:`, `ShipEntity.m:1748-1749`), and `abandonShip` took
    // each out of it and made it its own owner (`:11609-11624`).
    const twin = releaseTwin();
    queueOnly(twin, escortedRoll(twin), FREIGHTER_GATE);
    const mother = releaseNext(twin);
    abandon(twin, mother);

    // Act
    const first = releaseNext(twin);
    const second = releaseNext(twin);

    // Assert
    if (first === undefined || second === undefined) {
      throw new Error("no two escorts left");
    }
    for (const escort of [first, second]) {
      expect(escort).toMatchObject({ groupId: NO_ENTITY, ownerId: NO_ENTITY });
    }
    expect(twin.world.groups).toEqual([]);
  });

  it(
    "should still launch them with no group and no owner when the hulk is destroyed before they leave, across a snapshot",
    () => {
      // Arrange: Oolite released them at the abandonment (`:11609-11624`),
      // so the hulk's later death changes nothing for them.
      const { twin, ships } = queuedFreighter();
      const [launch] = launchesOf(sessionOf(twin), QUEUE_TICKS, 1);
      const mother = twin.world.store.get(launch?.id ?? NO_ENTITY);
      clearCorridor(twin);
      abandon(twin, mother);
      destroy(twin, mother);
      const restored = restoredCopy(twin);

      // Act
      const escorts = launchesOf(restored, QUEUE_TICKS, ships.length - 1);

      // Assert
      expect(escorts.map(({ role }) => role)).toEqual(
        ships.slice(1).map(() => "escort"),
      );
      for (const escort of escorts) {
        expect(escort).toMatchObject({
          groupId: NO_ENTITY,
          ownerId: NO_ENTITY,
        });
      }
      expect(restored.world.groups).toEqual([]);
    },
    SNAPSHOT_TIMEOUT_MS,
  );

  it("should launch a ship without a group when the world has no room for its record", () => {
    // Arrange
    const twin = releaseTwin();
    queueOnly(twin, escortedRoll(twin), FREIGHTER_GATE);
    twin.world.groups = Array.from({ length: MAX_WORLD_GROUPS }, (_, i) => ({
      id: 100_000 + i,
      leader: 100_000 + i,
    }));

    // Act
    const ship = releaseNext(twin);

    // Assert
    expect(ship?.groupId).toBe(NO_ENTITY);
    expect(twin.world.groups).toHaveLength(MAX_WORLD_GROUPS);
  });

  it("should drop a queued ship of a gate that launches nothing from the station", () => {
    // Arrange: only a forged snapshot holds one.
    const twin = releaseTwin();
    const [head, ...rest] = queueOnly(twin, 1, PIRATE_GATE);

    // Act
    const ship = releaseNext(twin);

    // Assert
    expect(head).toBeDefined();
    expect(ship).toBeUndefined();
    expect(twin.world.station.pending).toEqual(rest);
  });
});

describe("the launch of a repopulated freighter", () => {
  it("should let the freighter out first and then each escort, at least 6 s apart, in her group and owned by her", () => {
    // Arrange
    const { twin, ships } = queuedFreighter();
    const queued = twin.world.station.pending?.length;
    const early = launchesOf(sessionOf(twin), blockLeft(twin) - 1);

    // Act
    const launches = launchesOf(sessionOf(twin), QUEUE_TICKS);

    // Assert
    expect(queued).toBe(ships.length);
    expect(early).toEqual([]);
    expect(launches.map(({ role }) => role)).toEqual([
      "trader",
      ...ships.slice(1).map(() => "escort"),
    ]);
    expect(launches.map(({ specKey }) => specKey)).toEqual(
      ships.map(({ recordKey }) => recordKey),
    );
    const mother = launches[0]?.id;
    for (const [member, launch] of launches.entries()) {
      expect(launch.groupId).toBe(mother);
      expect(launch.ownerId).toBe(member === 0 ? NO_ENTITY : mother);
      expect(launch.leader).toBe(mother);
      if (member === 0) continue;
      expect(launch.tick - (launches[member - 1]?.tick ?? 0)).toBeGreaterThan(
        LAUNCH_DELAY_TICKS - 1,
      );
    }
    expect(twin.world.station.pending).toBeUndefined();
    expect(twin.world.station.launched).toBe(0);
  });

  it(
    "should launch the same ships in the same groups on the same ticks after a snapshot of the whole queue or of its rest",
    () => {
      // Arrange
      const { twin } = queuedFreighter();
      const whole = restoredCopy(twin);
      const start = twin.state.tick;
      const session = sessionOf(twin);
      const first = launchesOf(session, QUEUE_TICKS, 1);
      const rest = restoredCopy(twin);
      const left = QUEUE_TICKS - (twin.state.tick - start);

      // Act
      const uninterrupted = [...first, ...launchesOf(session, left)];
      const fromWhole = launchesOf(whole, QUEUE_TICKS);
      const fromRest = launchesOf(rest, left);

      // Assert
      expect(uninterrupted.length).toBeGreaterThan(2);
      expect(fromWhole).toEqual(uninterrupted);
      expect(fromRest).toEqual(uninterrupted.slice(1));
    },
    SNAPSHOT_TIMEOUT_MS,
  );
});

// Helpers

/** A launch as the step that made it left it. */
interface Launch {
  readonly id: number;
  readonly tick: number;
  readonly role: string | undefined;
  readonly specKey: string;
  readonly groupId: number;
  readonly ownerId: number;
  /** The leader of the ship's group record. */
  readonly leader: number | undefined;
}

/** What one flying session steps. */
interface Session {
  readonly player: FlightState;
  readonly world: World;
  readonly step: () => SimEvent[];
}

/** The ships of the freighter gate's first roll in the world seeded `seed`. */
function freighterOf(
  seed: number,
  facts: RepopulationFacts,
): readonly PlannedPopShip[] {
  return buildFreighter(
    facts.system,
    facts.records,
    repopDraws(seed, 1, FREIGHTER_GATE),
    { arriving: false },
  );
}

/** The first Lave epoch whose first freighter has two or more escorts. */
function escortedFreighter(): {
  readonly epoch: number;
  readonly seed: number;
  readonly ships: readonly PlannedPopShip[];
} {
  const facts = factsForcing(FREIGHTERS);
  for (let epoch = 1; epoch < 100; epoch += 1) {
    const seed = worldSeedFor(marketSeedForSystem(system.id), epoch);
    const ships = freighterOf(seed, facts);
    if (ships.length >= 3) return { epoch, seed, ships };
  }
  throw new Error("no epoch's freighter has two escorts");
}

/** A Lave twin with an escorted freighter in the station's queue ({@link queuedGroup}). */
function queuedFreighter(): {
  readonly twin: AiWorldTwin;
  readonly ships: readonly PlannedPopShip[];
} {
  const { epoch, ships } = escortedFreighter();
  const { twin } = queuedGroup(FREIGHTERS, FREIGHTER_GATE, epoch);
  return { twin, ships };
}

/**
 * A Lave twin with the group of gate `gate`, the one `force` fires, in the
 * station's queue and the launch block a second ahead, and no further fire.
 */
function queuedGroup(
  force: Forced,
  gate: number,
  epoch = 1,
): { readonly twin: AiWorldTwin; readonly size: number } {
  const twin = emptyTwin(force, epoch);
  twin.world.station.launchBlockedUntil = twin.state.tick + 120;
  twin.world.populator.nextTick = twin.state.tick + 1;
  twin.step();
  twin.world.populator.nextTick = MAX_UINT32;
  return { twin, size: shipsOf(twin, 1, gate).length };
}

/**
 * A repopulating Lave twin with the gates of `force` forced: no ship, the
 * player at rest 4 km off the station.
 */
function emptyTwin(force: Forced, epoch: number): AiWorldTwin {
  const twin = aiWorldTwin({
    epoch,
    repop: true,
    repopRates: (rates) => forced(rates, force),
    arrange: (world) => {
      for (const { id } of [...world.store.live]) killEntity(world, id);
      // No patrol replacement: the repopulator's launches are the subject.
      delete world.station.wakeAt;
    },
  });
  twin.state.speed = 0;
  twin.state.position = add(twin.layout.station.position, vec(4_000, 0, 0));
  twin.state.orientation = quatFromUnitVectors(vec(0, 0, -1), vec(-1, 0, 0));
  twin.step();
  return twin;
}

/** An empty twin none of whose gates fires, for a queue the test writes. */
function releaseTwin(): AiWorldTwin {
  return emptyTwin({}, 1);
}

/** The twin's repopulation facts. */
function factsOf(twin: AiWorldTwin): RepopulationFacts {
  const facts = twin.options.repopulation;
  if (facts === undefined) throw new Error("the twin has no facts");
  return facts;
}

/** The ships gate `gate` plans in roll `roll` of the twin's world. */
function shipsOf(
  twin: AiWorldTwin,
  roll: number,
  gate = FREIGHTER_GATE,
): readonly PlannedPopShip[] {
  return (
    planForGate(factsOf(twin), twin.world.worldSeed, roll, gate)?.ships ?? []
  );
}

/** The first roll `holds` for. */
function firstRoll(holds: (roll: number) => boolean): number {
  for (let roll = 1; roll < 1000; roll += 1) if (holds(roll)) return roll;
  throw new Error("no roll does");
}

/** The first roll of the twin's world whose group at gate `gate` is `like` that. */
function rollOf(
  twin: AiWorldTwin,
  gate: number,
  like: (ships: readonly PlannedPopShip[]) => boolean,
): number {
  return firstRoll((roll) => like(shipsOf(twin, roll, gate)));
}

/** The first roll of the twin's world whose freighter has two or more escorts. */
function escortedRoll(twin: AiWorldTwin): number {
  return rollOf(twin, FREIGHTER_GATE, ({ length }) => length > 2);
}

/** The queue entries of the group `ships` of gate `gate` in roll `roll`. */
function entriesOf(
  ships: readonly PlannedPopShip[],
  roll: number,
  gate: number,
): StationTrafficLaunch[] {
  return ships.map((_, member) => ({ kind: "traffic", roll, gate, member }));
}

/** Queue the group of gate `gate` in roll `roll` alone; a lone entry when it plans none. */
function queueOnly(
  twin: AiWorldTwin,
  roll: number,
  gate: number,
): StationTrafficLaunch[] {
  const entries = entriesOf(shipsOf(twin, roll, gate), roll, gate);
  twin.world.station.pending = [...entries];
  return entries;
}

/** The members of the queued traffic launches. */
function membersOf(twin: AiWorldTwin): number[] {
  return (twin.world.station.pending ?? []).map((entry) =>
    entry.kind === "traffic" ? entry.member : NO_ENTITY,
  );
}

/** The twin's docking port as the step builds it. */
function portOf(twin: AiWorldTwin): DockingPort {
  const port = dockingPortOf(
    twin.layout,
    twin.state.stationAngle,
    npcStepFactsFor(twin.options, twin.combat),
  );
  if (port === undefined) throw new Error("the twin has no port");
  return port;
}

/** The twin's port, which no ship of `ship`'s hull fits. */
function without(
  twin: AiWorldTwin,
  ship: PlannedPopShip | undefined,
): DockingPort {
  const port = portOf(twin);
  const hulls = new Map(port.hulls);
  hulls.delete(ship?.recordKey ?? "");
  return { ...port, hulls };
}

/** Release the queue's head into a clear corridor once the block allows it; the ship that left. */
function releaseNext(
  twin: AiWorldTwin,
  port: DockingPort = portOf(twin),
): Entity | undefined {
  const { world } = twin;
  clearCorridor(twin);
  const before = new Set(world.store.live.map(({ id }) => id));
  const tick = Math.max(twin.state.tick, world.station.launchBlockedUntil ?? 0);
  const { stationLaunch, repopulation } = twin.options;
  releasePending(world, port, twin.state, stationLaunch, tick, repopulation);
  return world.store.live.find(({ id }) => !before.has(id));
}

/** Move every ship of the twin's world far from the station, clear of the launch corridor. */
function clearCorridor({ world }: AiWorldTwin): void {
  for (const [i, ship] of world.store.live.entries()) {
    ship.position = vec(i * 1000, 1e6, 0);
  }
}

/** Destroy `ship`, as a step's commit leaves the world. */
function destroy(twin: AiWorldTwin, ship: Entity | undefined): void {
  if (ship === undefined) throw new Error("no ship left");
  killEntity(twin.world, ship.id);
  commitWorld(twin.world);
}

/**
 * Make `ship` abandon her ship through a laser hit of the player that leaves
 * her 2 energy (`resolveShots`, `abandonShip`), on the first step from the
 * twin's clock whose abandonment roll passes, with her kind fitted with an
 * escape pod for certain; then one step delivers what the hit queued.
 */
function abandon(twin: AiWorldTwin, ship: Entity | undefined): void {
  if (ship === undefined) throw new Error("no ship left");
  const facts = npcStepFactsFor(twin.options, twin.combat);
  const system = facts.system;
  const capsule = twin.options.combat?.debris?.capsule;
  if (system === undefined || capsule === undefined) {
    throw new Error("the twin has no ship kinds or capsule model");
  }
  const kinds = system.shipKinds.map((kind) =>
    kind.specKey === ship.specKey ? { ...kind, hasEscapePod: 1 } : kind,
  );
  const npc = { ...facts, system: { ...system, shipKinds: kinds } };
  const reaction: HitReaction = {
    victim: ship.id,
    aggressor: PLAYER_ID,
    kind: "laser",
    lethal: false,
    energyRemaining: 2,
    amount: 8,
  };
  const rolls = (): boolean =>
    shouldAbandon(
      twin.world,
      ship,
      reaction,
      kinds,
      capsule,
      twin.state.tick,
      0,
    ) !== undefined;
  for (let tries = 0; !rolls(); tries += 1) {
    if (tries >= 5_000) throw new Error("shouldAbandon never succeeded");
    twin.step();
  }
  ship.energy = 10;
  const hit: HitRecord = {
    kind: "laser",
    source: PLAYER_ID,
    target: ship.id,
    amount: 8,
    sourcePosition: twin.state.position,
  };
  resolveShots(
    twin.world,
    true,
    twin.state,
    twin.combat,
    [],
    twin.options,
    DT,
    twin.layout,
    AI_REGISTRY,
    undefined,
    [hit],
    npc,
  );
  if (!ship.hulk) throw new Error("the ship did not abandon");
  twin.step();
}

/** The freighter groups of the first `count` rolls. */
function freightersOf(
  facts: RepopulationFacts,
  count: number,
): (readonly PlannedPopShip[])[] {
  return Array.from(
    { length: count },
    (_, at) => planForGate(facts, SEED, at + 1, FREIGHTER_GATE)?.ships ?? [],
  );
}

/** Whether the group's freighter has the hull of a sunskim trader. */
function isSunskimmer([freighter]: readonly PlannedPopShip[]): boolean {
  return freighter?.role === "sunskim-trader";
}

/** A freighter with a trader's hull, launched from the twin's station. */
function traderLaunchedFrom(twin: AiWorldTwin): Entity {
  const roll = rollOf(
    twin,
    FREIGHTER_GATE,
    (ships) => ships.length === 1 && !isSunskimmer(ships),
  );
  queueOnly(twin, roll, FREIGHTER_GATE);
  const ship = releaseNext(twin);
  if (ship === undefined) throw new Error("no ship left");
  return ship;
}

/** The hulls of the escorts `setUpEscorts` gives the freighter of roll `roll`. */
function escortsSetUp(
  { system: facts, records }: RepopulationFacts,
  roll: number,
  addShipsRole: string,
): string[] {
  const draws = repopDraws(SEED, roll, FREIGHTER_GATE);
  const here = facts.systemIndex;
  const mother = createPlannedShip("trader", records, here, draws);
  if (mother === undefined) throw new Error("no trader");
  return setUpEscorts(
    mother,
    records,
    facts.government,
    draws,
    addShipsRole,
    here,
  ).map(({ recordKey }) => recordKey);
}

/** A queued courier of another roll. */
function queuedTraffic(member: number): StationTrafficLaunch {
  return { kind: "traffic", roll: 9, gate: COURIER_GATE, member };
}

function waitingTraffic(count: number): StationTrafficLaunch[] {
  return Array.from({ length: count }, (_, member) => queuedTraffic(member));
}

/** The ticks the twin's launch block still has to run. */
function blockLeft(twin: AiWorldTwin): number {
  return (twin.world.station.launchBlockedUntil ?? 0) - twin.state.tick;
}

function sessionOf(twin: AiWorldTwin): Session {
  return {
    player: twin.state,
    world: twin.world,
    step: () => twin.step(),
  };
}

/** A copy of the twin's session whose world went through its snapshot's text. */
function restoredCopy(twin: AiWorldTwin): Session {
  const text: unknown = JSON.parse(JSON.stringify(snapshotWorld(twin.world)));
  const world = restoreWorld(parseWorldSnapshot(text));
  const player = structuredClone(twin.state);
  const combat = structuredClone(twin.combat);
  return {
    player,
    world,
    step: () =>
      stepSim(
        player,
        world,
        twin.layout,
        twin.config,
        ZERO_INTENT,
        [],
        DT,
        twin.options,
        combat,
      ),
  };
}

/** Step `ticks` ticks, or until `count` ships have appeared; the ships that did. */
function launchesOf(
  { player, world, step }: Session,
  ticks: number,
  count = Infinity,
): Launch[] {
  const launches: Launch[] = [];
  const seen = new Set(world.store.live.map(({ id }) => id));
  for (let i = 0; i < ticks && launches.length < count; i += 1) {
    step();
    for (const entity of world.store.live) {
      if (seen.has(entity.id)) continue;
      seen.add(entity.id);
      launches.push({
        id: entity.id,
        tick: player.tick,
        role: entity.role,
        specKey: entity.specKey,
        groupId: entity.groupId,
        ownerId: entity.ownerId,
        leader: world.groups.find(({ id }) => id === entity.groupId)?.leader,
      });
    }
  }
  return launches;
}

/** Add `count` ships far from every body. */
function addShips(world: World, count: number): void {
  for (let i = 0; i < count; i += 1) {
    const result = spawnEntity(
      world,
      {
        kind: "ship",
        specKey: "filler",
        scanClass: "CLASS_NEUTRAL",
        position: vec(i * 1000, 1e6, 0),
        orientation: identity(),
        radius: 10,
      },
      0,
    );
    if (!result.ok) throw new Error(`ship refused: ${result.reason}`);
  }
}

function queuedPolice(): StationPending {
  return { kind: "police", role: "police", target: PLAYER_ID };
}
