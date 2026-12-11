// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The repopulator's gates on a fire of its clock (Phase 26, plan 26-08,
 * WORLD-19 criteria 1 and 2, D-01).
 *
 * The gates are forced through the rates the facts carry: a rate of 1 always
 * fires (the draw is below 1) and a rate of 0 never does. The expected
 * values come from Oolite's script and engine, never from a run:
 * `_wormholePos` puts an arrival 2 to 5 km from the witchpoint, the origin
 * (`oolite-populator.js:2348-2356`), and a ship added there comes out of
 * witchspace heading for the planet at 50 m/s (`ShipEntity.m:11800-11825`).
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import type { SimEvent } from "../../../../src/sim/events.js";
import {
  identity,
  length,
  rotate,
  sub,
  vec,
} from "../../../../src/sim/math.js";
import type { RepopulationFacts } from "../../../../src/sim/npc/stats.js";
import type { Entity } from "../../../../src/sim/world/entity.js";
import { NO_ENTITY, PLAYER_ID } from "../../../../src/sim/world/ids.js";
import {
  MAX_WORLD_GROUPS,
  REPOPULATION_ENTITY_LIMIT,
} from "../../../../src/sim/world/limits.js";
import { buildNeighbourhood } from "../../../../src/sim/world/neighbourhood.js";
import {
  REPOPULATOR_INCOMING_KEYS,
  REPOPULATOR_OUTGOING_KEYS,
  repopulatorRates,
  systemFactsFrom,
} from "../../../../src/sim/world/population/plan.js";
import type {
  RepopulatorRates,
  SystemFacts,
} from "../../../../src/sim/world/population/plan.js";
import { planForGate } from "../../../../src/sim/world/population/repop-plans.js";
import {
  gateDraw,
  REPOP_SLOT_BRANCH,
} from "../../../../src/sim/world/population/repop-streams.js";
import { repopulate } from "../../../../src/sim/world/population/repopulate.js";
import { populationDraws } from "../../../../src/sim/world/population/streams.js";
import { POPULATOR_ENTRIES } from "../../../../src/sim/world/population/table.js";
import { buildFreighter } from "../../../../src/sim/world/population/traders.js";
import { createWorld, spawnEntity } from "../../../../src/sim/world/world.js";
import type { StationPending, World } from "../../../../src/sim/world/world.js";
import {
  aiWorldTwin,
  committedAiTrafficContent,
} from "../../../helpers/ai-world.js";
import { laveFixture } from "../../../helpers/lave.js";
import { galaxySystems } from "../../../helpers/population-fixtures.js";

const { system, layout } = laveFixture();

const SEED = 0x1234abcd;

/** Any world seed. */
const WORLD_SEED = fc.integer({ min: 0, max: 0xffffffff });

/** The two gates of the light packs, remote and returning, which share a cap. */
const LIGHT_PACKS: Forced = {
  incoming: ["pirateLightPacks", "pirateLightPacksReturn"],
};

/** The remote heavy pack's gate: the largest group a gate creates. */
const HEAVY_PACK: Forced = { incoming: ["pirateHeavyPacks"] };

/** Every gate of the script. */
const EVERY_GATE: Forced = {
  incoming: REPOPULATOR_INCOMING_KEYS,
  outgoing: REPOPULATOR_OUTGOING_KEYS,
  shuttle: true,
};

/** The most ticks a clock waits for its first fire: 20 s at 120 Hz, and one. */
const FIRST_FIRE_TICKS = 2402;

describe("repopulate", () => {
  it("should bring a trader group in 2 to 5 km from the witchpoint on the first fire, thinking on that tick", () => {
    // Arrange
    const twin = aiWorldTwin({
      repop: true,
      repopRates: (rates) => forced(rates, { incoming: ["traderFreighters"] }),
    });

    // Act
    const fire = stepToFire(twin);

    // Assert
    expect(fire.gates).toEqual([{ gate: 0, outcome: "created" }]);
    const trader = fire.newShips.find((ship) => ship.role === "trader");
    if (trader === undefined) throw new Error("no trader arrived");
    // One tick of flight at most after the spawn: under a metre.
    expect(length(trader.position)).toBeGreaterThan(2000 - 1);
    expect(length(trader.position)).toBeLessThan(5000 + 1);
    expect(trader.spawnTick).toBe(fire.tick);
    // A think that was due on the spawn tick and did not run is still due.
    expect(trader.ai?.nextThinkTick).toBeGreaterThan(fire.tick);
  });

  it("should bring the same group in again for the same world seed and roll", () => {
    // Arrange
    const first = createWorld(SEED);
    const second = createWorld(SEED);
    const facts = factsForcing({ incoming: ["traderFreighters"] });

    // Act
    fireOnce(first, facts);
    fireOnce(second, facts);

    // Assert
    expect(first.store.live.length).toBeGreaterThan(0);
    expect(second.store.live).toEqual(first.store.live);
  });

  it("should draw the group from streams the initial population of that seed never uses", () => {
    // Arrange
    const world = createWorld(SEED);
    const facts = factsForcing({ incoming: ["traderFreighters"] });

    // Act
    fireOnce(world, facts);

    // Assert: the founder's accuracy is a continuous draw, so it tells the
    // streams apart.
    const initial = new Set(
      POPULATOR_ENTRIES.flatMap(({ ordinal }) =>
        [0, 1, 2, 3].map(
          (groupIndex) =>
            buildFreighter(
              facts.system,
              facts.records,
              populationDraws(SEED, ordinal, groupIndex),
              { arriving: true },
            )[0]?.accuracy,
        ),
      ),
    );
    const [founder] = world.store.live;
    expect(initial.size).toBeGreaterThan(POPULATOR_ENTRIES.length);
    expect(initial.has(founder?.steer.accuracy)).toBe(false);
  });

  it("should bring the leader out of witchspace heading for the planet at 50 m/s", () => {
    // Arrange
    const world = createWorld(SEED);

    // Act
    fireOnce(world, factsForcing({ incoming: ["traderFreighters"] }));

    // Assert: each tilt of `getWitchspaceExitRotation` is at most 128 / 1024
    // (Universe.m:8776-8791), so the nose stays within about 20 degrees of
    // the planet's direction, Wegolite's -z.
    const [leader] = world.store.live;
    if (leader === undefined) throw new Error("no ship arrived");
    const nose = rotate(leader.orientation, vec(0, 0, -1));
    expect(-nose.z).toBeGreaterThan(Math.cos((21 * Math.PI) / 180));
    expect(leader.speed).toBe(50);
  });
});

describe("repopulate's incoming gates", () => {
  it.each([
    [0, "traderFreighters", "trader"],
    [1, "traderCouriers", "trader-courier"],
    [2, "traderSmugglers", "trader-smuggler"],
    [3, "pirateLightPacks", "pirate-light-freighter"],
    [4, "pirateLightPacksReturn", "pirate-light-freighter"],
    [5, "pirateMediumPacks", "pirate-medium-freighter"],
    [6, "pirateMediumPacksReturn", "pirate-medium-freighter"],
    [7, "pirateHeavyPacks", "pirate-heavy-freighter"],
    [8, "pirateHeavyPacksReturn", "pirate-heavy-freighter"],
  ] as const)(
    "should bring gate %i's group (%s) in at the wormhole, led by a %s",
    (gate, key, role) => {
      // Arrange
      const world = createWorld(SEED);

      // Act
      const gates = fireOnce(world, factsForcing({ incoming: [key] }));

      // Assert
      expect(gates).toEqual([{ gate, outcome: "created" }]);
      const [leader] = world.store.live;
      if (leader === undefined) throw new Error("no ship arrived");
      expect(leader.role).toBe(role);
      expect(length(leader.position)).toBeGreaterThanOrEqual(2000 - 1e-6);
      expect(length(leader.position)).toBeLessThanOrEqual(5000 + 1e-6);
    },
  );

  // oolite-populator.js:1046: a draw below 0.5 is a short courier, for this
  // system, and any other a long one, for one within 25 LY.
  it("should send a courier here or on to a farther system by its branch draw", () => {
    // Arrange
    const facts = factsForcing({});
    const rolls = Array.from({ length: 20 }, (_, roll) => roll + 1);

    // Act
    const endsHere = rolls.map((roll) => {
      const courier = planForGate(facts, SEED, roll, 1)?.ships[0];
      return courier?.destinationSystem === system.systemIndex;
    });

    // Assert
    const isShort = rolls.map(
      (roll) => gateDraw(SEED, roll, 1, REPOP_SLOT_BRANCH) < 0.5,
    );
    expect(new Set(isShort).size).toBe(2);
    expect(endsHere).toEqual(isShort);
  });

  // `_addPiratePack`'s counts (oolite-populator.js:1875-1953): a class of k
  // has floor(k + (0.5 + r1 - r2)) ships, so k - 1 to k + 1 and never below 0.
  it.each([
    ["pirateLightPacks", "pirate-light-freighter", [2, 1, -1, 0]],
    ["pirateLightPacksReturn", "pirate-light-freighter", [2, 1, -1, 0]],
    ["pirateMediumPacks", "pirate-medium-freighter", [3, 2, 0, 1]],
    ["pirateMediumPacksReturn", "pirate-medium-freighter", [3, 2, 0, 1]],
    ["pirateHeavyPacks", "pirate-heavy-freighter", [4, 4, 2, 2]],
    ["pirateHeavyPacksReturn", "pirate-heavy-freighter", [4, 4, 2, 2]],
  ] as const)(
    "should give the %s pack its leader and its fighters within 4 km, whatever the seed",
    (key, leaderRole, [light, medium, heavy, interceptors]) => {
      const facts = factsForcing({ incoming: [key] });
      fc.assert(
        fc.property(WORLD_SEED, (seed) => {
          // Arrange
          const world = createWorld(seed);

          // Act
          fireOnce(world, facts);

          // Assert: the ships the script added itself, not the escorts.
          const added = world.store.live.filter(
            ({ ownerId }) => ownerId === NO_ENTITY,
          );
          const countOf = (role: string): number =>
            added.filter((ship) => ship.role === role).length;
          expect(countOf(leaderRole)).toBe(1);
          let fighters = 0;
          for (const [role, k] of [
            ["pirate-light-fighter", light],
            ["pirate-medium-fighter", medium],
            ["pirate-heavy-fighter", heavy],
            ["pirate-interceptor", interceptors],
          ] as const) {
            expect(countOf(role)).toBeGreaterThanOrEqual(Math.max(0, k - 1));
            expect(countOf(role)).toBeLessThanOrEqual(Math.max(0, k + 1));
            fighters += countOf(role);
          }
          expect(added).toHaveLength(1 + fighters);
          const [leader] = added;
          if (leader === undefined) throw new Error("no ship arrived");
          for (const ship of added) {
            expect(
              length(sub(ship.position, leader.position)),
            ).toBeLessThanOrEqual(4000 + 1e-6);
          }
        }),
        { numRuns: 25 },
      );
    },
  );

  it.each([
    [4, "light"],
    [6, "medium"],
    [8, "heavy"],
  ])(
    "should send gate %i's returning %s pack from here to a safer system nearby with the fuel for it",
    (gate) => {
      // Arrange: two systems within 3.5 LY; only one has a government above
      // Lave's 3, which `_nearbySafeSystem(government + 1)` asks for.
      const facts = withVeryLocals(
        [
          { systemIndex: 129, government: 3 },
          { systemIndex: 55, government: 4 },
        ],
        2.4,
      );

      // Act
      const pack = planForGate(facts, SEED, 1, gate)?.ships ?? [];

      // Assert: `_setReturnFuel` leaves 7 less the 2.4 LY, in tenths.
      expect(pack.length).toBeGreaterThan(0);
      const [leader, ...others] = pack;
      expect(leader).toMatchObject({
        homeSystem: system.systemIndex,
        destinationSystem: 55,
        fuel: 46,
      });
      for (const ship of others) {
        if (ship.ownerIndex !== null) continue;
        expect(ship.homeSystem).toBe(system.systemIndex);
        expect(ship.destinationSystem).toBe(55);
      }
    },
  );

  it("should give a returning pack with no safer system nearby this system and full fuel", () => {
    // Arrange
    const facts = withVeryLocals([{ systemIndex: 129, government: 3 }], 2.4);

    // Act
    const [leader] = planForGate(facts, SEED, 1, 4)?.ships ?? [];

    // Assert
    expect(leader).toMatchObject({
      homeSystem: system.systemIndex,
      destinationSystem: system.systemIndex,
      fuel: 70,
    });
  });

  it("should report a gate whose builder finds no ship as empty", () => {
    // Arrange
    const world = createWorld(SEED);
    const facts = factsForcing({ incoming: ["traderFreighters"] });

    // Act
    const gates = fireOnce(world, { ...facts, records: [] });

    // Assert
    expect(gates).toEqual([{ gate: 0, outcome: "empty" }]);
    expect(world.store.live).toEqual([]);
  });
});

describe("repopulate's gates without a group", () => {
  it.each([
    [9, { incoming: ["hunterMediumPacks"] }],
    [10, { incoming: ["hunterMediumPacksReturn"] }],
    [11, { incoming: ["hunterHeavyPacks"] }],
    [12, { incoming: ["hunterHeavyPacksReturn"] }],
    [13, { incoming: ["thargoidScouts"] }],
    [14, { incoming: ["thargoidStrikes"] }],
    [24, { outgoing: ["hunterMediumPacks"] }],
    [25, { outgoing: ["hunterHeavyPacks"] }],
    [26, { outgoing: ["assassins"] }],
    [29, { shuttle: true }],
  ] satisfies [number, Forced][])(
    "should report cut gate %i as cut and create nothing",
    (gate, force) => {
      // Arrange
      const world = createWorld(SEED);

      // Act
      const gates = fireOnce(world, factsForcing(force));

      // Assert
      expect(gates).toEqual([{ gate, outcome: "cut" }]);
      expect(world.store.live).toEqual([]);
    },
  );

  // The station gates go with plan 26-09 and the planet gates with 26-10.
  it.each([
    [15, "traderFreighters"],
    [16, "traderCouriers"],
    [17, "traderSmugglers"],
    [18, "pirateIndependents"],
    [19, "pirateLightPacks"],
    [20, "pirateMediumPacks"],
    [21, "pirateHeavyPacks"],
    [22, "pirateAegisRaiders"],
    [23, "hunterLightPacks"],
    [27, "policePacks"],
    [28, "policeInterceptors"],
  ] as const)(
    "should report gate %i (%s), whose launch place has no port yet, as unplaced",
    (gate, key) => {
      // Arrange
      const world = createWorld(SEED);

      // Act
      const gates = fireOnce(world, factsForcing({ outgoing: [key] }));

      // Assert
      expect(gates).toEqual([{ gate, outcome: "unplaced" }]);
      expect(world.store.live).toEqual([]);
    },
  );

  it("should list every gate once, in script order, when all of them fire", () => {
    // Arrange
    const world = createWorld(SEED);

    // Act
    const gates = fireOnce(world, factsForcing(EVERY_GATE));

    // Assert: the outgoing heavy packs (gate 21) share the cap of 2 the two
    // incoming ones have just filled.
    const created = Array<string>(9).fill("created");
    expect(gates.map(({ gate }) => gate)).toEqual([...Array(30).keys()]);
    expect(gates.map(({ outcome }) => outcome)).toEqual([
      ...created,
      ...Array<string>(6).fill("cut"),
      ...Array<string>(6).fill("unplaced"),
      "cap-skipped",
      ...Array<string>(2).fill("unplaced"),
      ...Array<string>(3).fill("cut"),
      ...Array<string>(2).fill("unplaced"),
      "cut",
    ]);
  });
});

describe("repopulate's role caps", () => {
  it("should skip both gates of a cap that is already full", () => {
    // Arrange: the light packs' cap is below 6 live leaders.
    const world = createWorld(SEED);
    addShips(world, 6, "pirate-light-freighter");

    // Act
    const gates = fireOnce(world, factsForcing(LIGHT_PACKS));

    // Assert
    expect(gates).toEqual([
      { gate: 3, outcome: "cap-skipped" },
      { gate: 4, outcome: "cap-skipped" },
    ]);
    expect(world.store.live).toHaveLength(6);
  });

  it("should let only the first of two gates sharing a cap fill its last place", () => {
    // Arrange
    const world = createWorld(SEED);
    addShips(world, 5, "pirate-light-freighter");

    // Act
    const gates = fireOnce(world, factsForcing(LIGHT_PACKS));

    // Assert
    expect(gates).toEqual([
      { gate: 3, outcome: "created" },
      { gate: 4, outcome: "cap-skipped" },
    ]);
  });

  it("should let both gates sharing a cap through with two places left", () => {
    // Arrange
    const world = createWorld(SEED);
    addShips(world, 4, "pirate-light-freighter");

    // Act
    const gates = fireOnce(world, factsForcing(LIGHT_PACKS));

    // Assert
    expect(gates).toEqual([
      { gate: 3, outcome: "created" },
      { gate: 4, outcome: "created" },
    ]);
  });

  it("should count a cap's live ships by primary role alone", () => {
    // Arrange: none of these is a leader of the light packs.
    const world = createWorld(SEED);
    addShips(world, 10, "pirate-light-fighter");

    // Act
    const gates = fireOnce(world, factsForcing(LIGHT_PACKS));

    // Assert
    expect(gates.map(({ outcome }) => outcome)).toEqual(["created", "created"]);
  });

  it("should report a cut gate over its cap as cap-skipped", () => {
    // Arrange: the incoming medium hunters' cap is below 5.
    const world = createWorld(SEED);
    addShips(world, 5, "hunter-medium");

    // Act
    const gates = fireOnce(
      world,
      factsForcing({ incoming: ["hunterMediumPacks"] }),
    );

    // Assert
    expect(gates).toEqual([{ gate: 9, outcome: "cap-skipped" }]);
  });
});

describe("repopulate's entity ceiling (D-01)", () => {
  it("should create a group that takes the world to exactly the limit", () => {
    // Arrange
    const size = heavyPackSize(SEED);
    const world = createWorld(SEED);
    addShips(world, REPOPULATION_ENTITY_LIMIT - size, "filler");

    // Act
    const gates = fireOnce(world, factsForcing(HEAVY_PACK));

    // Assert
    expect(gates).toEqual([{ gate: 7, outcome: "created" }]);
    expect(world.store.live).toHaveLength(152);
  });

  it("should skip a group one ship over the limit and leave the world as it was", () => {
    // Arrange
    const size = heavyPackSize(SEED);
    const world = createWorld(SEED);
    addShips(world, REPOPULATION_ENTITY_LIMIT - size + 1, "filler");
    const before = structuredClone(world.store.live);

    // Act
    const gates = fireOnce(world, factsForcing(HEAVY_PACK));

    // Assert
    expect(gates).toEqual([{ gate: 7, outcome: "ceiling-skipped" }]);
    expect(world.store.live).toEqual(before);
    expect(world.station.pending).toBeUndefined();
  });

  it("should skip a group whose record the world has no room for", () => {
    // Arrange
    const world = createWorld(SEED);
    world.groups = Array.from({ length: MAX_WORLD_GROUPS }, (_, i) => ({
      id: 10_000 + i,
      leader: 10_000 + i,
    }));

    // Act
    const gates = fireOnce(world, factsForcing(HEAVY_PACK));

    // Assert
    expect(gates).toEqual([{ gate: 7, outcome: "ceiling-skipped" }]);
    expect(world.store.live).toEqual([]);
  });

  it("should never take live ships and queued traffic and patrols over the limit, nor skip a group that fits", () => {
    fc.assert(
      fc.property(
        WORLD_SEED,
        fc.integer({ min: 0, max: 16 }),
        fc.integer({ min: 0, max: 8 }),
        fc.integer({ min: 0, max: 8 }),
        fc.integer({ min: -4, max: 4 }),
        (seed, traffic, patrols, police, room) => {
          // Arrange: `room` places stay free after the group, or are missing.
          // Police launches answer an attack and are outside the ceiling.
          const size = heavyPackSize(seed);
          const live = 152 - traffic - patrols - size - room;
          const world = createWorld(seed);
          addShips(world, live, "filler");
          const queued = [
            ...Array.from({ length: police }, queuedPolice),
            ...Array.from({ length: traffic }, queuedTraffic),
            ...Array.from({ length: patrols }, queuedPatrol),
          ];
          if (queued.length > 0) world.station.pending = queued;

          // Act
          const gates = fireOnce(world, factsForcing(HEAVY_PACK));

          // Assert
          const fits = room >= 0;
          expect(gates).toEqual([
            { gate: 7, outcome: fits ? "created" : "ceiling-skipped" },
          ]);
          expect(world.store.live).toHaveLength(fits ? live + size : live);
        },
      ),
      { numRuns: 60 },
    );
  });
});

// Helpers

/** The gates to force, by direction and rate key. */
interface Forced {
  readonly incoming?: readonly (keyof RepopulatorRates["incoming"])[];
  readonly outgoing?: readonly (keyof RepopulatorRates["outgoing"])[];
  readonly shuttle?: boolean;
}

/** `rates` with the named gates always firing and every other never. */
function forced(rates: RepopulatorRates, force: Forced): RepopulatorRates {
  const incoming = { ...rates.incoming };
  for (const key of Object.keys(incoming) as (keyof typeof incoming)[]) {
    incoming[key] = force.incoming?.includes(key) === true ? 1 : 0;
  }
  const outgoing = { ...rates.outgoing };
  for (const key of Object.keys(outgoing) as (keyof typeof outgoing)[]) {
    outgoing[key] = force.outgoing?.includes(key) === true ? 1 : 0;
  }
  return { incoming, outgoing, shuttle: force.shuttle === true ? 1 : 0 };
}

/** Lave's facts as the session builds them. */
function laveFacts(): SystemFacts {
  return systemFactsFrom(
    system,
    buildNeighbourhood(galaxySystems(0), system.systemIndex),
    layout,
  );
}

/** Lave's repopulation facts with the named gates forced. */
function factsForcing(force: Forced): RepopulationFacts {
  const content = committedAiTrafficContent();
  if (content.ai === undefined) throw new Error("no AI tables");
  const facts = laveFacts();
  return {
    rates: forced(repopulatorRates(facts), force),
    system: facts,
    records: content.populationRecords,
    autoAi: content.ai.autoAiMap,
  };
}

/**
 * Lave's facts with `systems` its only systems within 3.5 LY, each `distance`
 * light years away.
 */
function withVeryLocals(
  systems: readonly {
    readonly systemIndex: number;
    readonly government: number;
  }[],
  distance: number,
): RepopulationFacts {
  const facts = factsForcing({});
  return {
    ...facts,
    system: {
      ...facts.system,
      neighbourhood: {
        ...facts.system.neighbourhood,
        verylocals: systems.map((other) => ({
          economy: 0,
          techLevelRaw: 5,
          ...other,
        })),
        distanceTo: (index) =>
          systems.some(({ systemIndex }) => systemIndex === index)
            ? distance
            : undefined,
      },
    },
  };
}

/** Add `count` ships of primary role `role` far from the witchpoint. */
function addShips(world: World, count: number, role: string): void {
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
        role,
      },
      0,
    );
    if (!result.ok) throw new Error(`ship refused: ${result.reason}`);
  }
}

/** The ships the heavy pack's gate creates in an empty world seeded `seed`. */
function heavyPackSize(seed: number): number {
  const world = createWorld(seed);
  fireOnce(world, factsForcing(HEAVY_PACK));
  return world.store.live.length;
}

function queuedPolice(): StationPending {
  return { kind: "police", role: "police", target: PLAYER_ID };
}

function queuedTraffic(): StationPending {
  return { kind: "traffic", roll: 1, gate: 15, member: 0 };
}

function queuedPatrol(): StationPending {
  return { kind: "patrol", role: "police" };
}

/** Fire `world`'s clock once, at tick 10; the gates its event lists. */
function fireOnce(
  world: World,
  facts: RepopulationFacts,
): Extract<SimEvent, { kind: "repopulated" }>["gates"] {
  world.populator.nextTick = 10;
  const events: SimEvent[] = [];
  repopulate(world, facts, layout, 10, events);
  const [event] = events;
  if (event?.kind !== "repopulated") throw new Error("the clock did not fire");
  return event.gates;
}

/** Step the twin at rest to its first fire: the tick, its gates, the new ships. */
function stepToFire(twin: ReturnType<typeof aiWorldTwin>): {
  readonly tick: number;
  readonly gates: readonly unknown[];
  readonly newShips: readonly Entity[];
} {
  for (let i = 0; i < FIRST_FIRE_TICKS; i += 1) {
    const before = new Set(twin.world.store.live.map(({ id }) => id));
    for (const event of twin.step()) {
      if (event.kind !== "repopulated") continue;
      return {
        tick: twin.state.tick,
        gates: event.gates,
        newShips: twin.world.store.live.filter(
          (entity) => entity.kind === "ship" && !before.has(entity.id),
        ),
      };
    }
  }
  throw new Error("the clock did not fire");
}
