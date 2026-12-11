// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The repopulator's pirates, launched from the main planet (Phase 26, plan
 * 26-10, WORLD-19 criterion 1).
 *
 * The rules are Oolite's: `_repositionForLaunch` puts each ship 250 m above
 * the surface, nose out, at its top speed (`oolite-populator.js:2418-2452`).
 * An independent pirate launched there gets its bounty alone
 * (`_addIndependentPirate`, `:1696-1734`), a pack no pirate goods
 * (`_addPiratePack`, `:1796-1873`), and no ship escorts: the engine sets them
 * up at the planet's centre, where the planet destroys them
 * (`OOPlanetEntity.m:700-712`, `Entity.m:825-828`). The Aegis raiders are
 * `_addAegisRaiders` (`:1954-1978`).
 */

import { describe, expect, it } from "vitest";

import {
  identity,
  length,
  normalizeVec,
  rotate,
  scale,
  sub,
  vec,
} from "../../../../src/sim/math.js";
import type { Vec3 } from "../../../../src/sim/math.js";
import type { RepopulationFacts } from "../../../../src/sim/npc/stats.js";
import type { Entity } from "../../../../src/sim/world/entity.js";
import { CARGO_KINDS } from "../../../../src/sim/world/entity.js";
import { NO_ENTITY } from "../../../../src/sim/world/ids.js";
import { REPOPULATION_ENTITY_LIMIT } from "../../../../src/sim/world/limits.js";
import type { PlannedPopShip } from "../../../../src/sim/world/population/groups.js";
import { repopulatorRates } from "../../../../src/sim/world/population/plan.js";
import { repositionForLaunch } from "../../../../src/sim/world/population/repop-places.js";
import { planForGate } from "../../../../src/sim/world/population/repop-plans.js";
import {
  gateDraw,
  REPOP_SLOT_BRANCH,
  repopStream,
} from "../../../../src/sim/world/population/repop-streams.js";
import { createWorld, spawnEntity } from "../../../../src/sim/world/world.js";
import type { World } from "../../../../src/sim/world/world.js";
import {
  aiWorldTwin,
  committedAiTrafficContent,
} from "../../../helpers/ai-world.js";
import { laveFixture } from "../../../helpers/lave.js";
import {
  factsForcing,
  fireOnce,
  forced,
  stepToFire,
  withVeryLocals,
} from "../../../helpers/repop-fire.js";
import type { Forced } from "../../../helpers/repop-fire.js";

const { layout, system } = laveFixture();
const { flight } = committedAiTrafficContent();

const SEED = 0x1234abcd;

const INDEPENDENTS: Forced = { outgoing: ["pirateIndependents"] };
const INDEPENDENT_GATE = 18;

const HEAVY_GATE = 21;
const RAIDERS: Forced = { outgoing: ["pirateAegisRaiders"] };
const RAIDER_GATE = 22;

/** The roles a pack's ships have beside its leader's. */
const ASSISTANTS = [
  "pirate-light-fighter",
  "pirate-medium-fighter",
  "pirate-heavy-fighter",
  "pirate-interceptor",
];

describe("repopulate's independent pirates", () => {
  it("should launch from the planet, nose out and drifting out at top speed", () => {
    // Arrange
    const world = createWorld(SEED);

    // Act
    const gates = fireOnce(world, factsForcing(INDEPENDENTS));

    // Assert
    expect(gates).toEqual([{ gate: INDEPENDENT_GATE, outcome: "created" }]);
    const pirates = shipsOf(world);
    expect(pirates.length).toBeGreaterThan(0);
    for (const pirate of pirates) {
      expect(pirate.role).toBe("pirate");
      expectLaunched(pirate);
    }
  });

  it("should get a bounty by the group's size, and nothing else the script gives a pirate in space", () => {
    // Arrange
    const world = createWorld(SEED);
    const facts = factsForcing(INDEPENDENTS);

    // Act
    fireOnce(world, facts);

    // Assert: 20 + government + size + floor(r * 8), and the hull's own kit.
    const pirates = shipsOf(world);
    expect(pirates.length).toBeGreaterThan(0);
    const least = 20 + facts.system.government + pirates.length;
    for (const pirate of pirates) {
      expect(pirate.bounty).toBeGreaterThanOrEqual(least);
      expect(pirate.bounty).toBeLessThanOrEqual(least + 7);
      expect(pirate.weaponTypes).toEqual({
        fore: null,
        aft: null,
        port: null,
        starboard: null,
      });
      expect(pirate.cargo).toBe(0);
      expect(CARGO_KINDS[pirate.cargoKind]).toBe("unset");
    }
  });

  it.each([
    [0, 2, 6],
    [7, 1, 6],
  ])(
    "should come 2 to 6 strong, and 1 to 6 where government %i is safer than their number",
    (government, least, most) => {
      // Arrange
      const facts = factsForcing(INDEPENDENTS);
      const there = { ...facts, system: { ...facts.system, government } };

      // Act
      const sizes = plansOf(there, INDEPENDENT_GATE, 500).map(
        (ships) => ships.length,
      );

      // Assert
      expect(Math.min(...sizes)).toBe(least);
      expect(Math.max(...sizes)).toBe(most);
    },
  );

  it("should keep the skill it is born with", () => {
    // Arrange: a pirate in space of an anarchy gets a skill bias of 4.
    const facts = factsForcing(INDEPENDENTS);
    const anarchy = { ...facts, system: { ...facts.system, government: 0 } };

    // Act: enough pirates that a raised skill shows in its mean.
    const pirates = plansOf(anarchy, INDEPENDENT_GATE, 100).flat();

    // Assert: `randf() * 10 - 5`, uniform over -5 to 5.
    expect(pirates.length).toBeGreaterThan(100);
    const mean =
      pirates.reduce((sum, { accuracy }) => sum + accuracy, 0) / pirates.length;
    expect(Math.abs(mean)).toBeLessThan(0.75);
    expect(
      Math.max(...pirates.map(({ accuracy }) => accuracy)),
    ).toBeLessThanOrEqual(5);
  });

  it("should think on the tick it launches", () => {
    // Arrange
    const twin = aiWorldTwin({
      repop: true,
      repopRates: (rates) => forced(rates, INDEPENDENTS),
    });

    // Act
    const fire = stepToFire(twin);

    // Assert: a think that was due on the spawn tick and did not run is
    // still due.
    expect(fire.gates).toEqual([
      { gate: INDEPENDENT_GATE, outcome: "created" },
    ]);
    const pirates = fire.newShips.filter(({ role }) => role === "pirate");
    expect(pirates.length).toBeGreaterThan(0);
    for (const pirate of pirates) {
      expect(pirate.spawnTick).toBe(fire.tick);
      expect(pirate.ai?.nextThinkTick).toBeGreaterThan(fire.tick);
      // One tick of drift after the launch: under 4 m.
      expect(surfaceHeight(pirate.position)).toBeGreaterThan(250 - 1);
      expect(surfaceHeight(pirate.position)).toBeLessThan(250 + 4);
      // The same tick's thrust brakes the drift by a few m/s at most.
      const topSpeed = topSpeedOf(pirate.specKey);
      expect(length(pirate.velocity)).toBeGreaterThan(topSpeed - 10);
      expect(length(pirate.velocity)).toBeLessThan(topSpeed);
    }
  });
});

describe("repopulate's pirate packs from here", () => {
  // oolite-populator.js:1197, :1212, :1227: a draw below the threshold is a
  // pack that stays, and any other one bound for a safer system.
  it.each([
    [19, "pirateLightPacks", "pirate-light-freighter", "local", 0.83],
    [19, "pirateLightPacks", "pirate-light-freighter", "outbound", 0.83],
    [20, "pirateMediumPacks", "pirate-medium-freighter", "local", 0.5],
    [20, "pirateMediumPacks", "pirate-medium-freighter", "outbound", 0.5],
    [21, "pirateHeavyPacks", "pirate-heavy-freighter", "local", 0.5],
    [21, "pirateHeavyPacks", "pirate-heavy-freighter", "outbound", 0.5],
  ] as const)(
    "should launch gate %i's pack (%s), a %s and its fighters, from the planet (%s)",
    (gate, key, leaderRole, route, threshold) => {
      // Arrange: the one safer system within 3.5 LY is 55.
      const seed = firstSeed(
        (candidate) =>
          gateDraw(candidate, 1, gate, REPOP_SLOT_BRANCH) < threshold ===
          (route === "local"),
      );
      const world = createWorld(seed);
      const facts = {
        ...withVeryLocals([{ systemIndex: 55, government: 4 }], 2.4),
        rates: factsForcing({ outgoing: [key] }).rates,
      };

      // Act
      const gates = fireOnce(world, facts);

      // Assert
      expect(gates).toEqual([{ gate, outcome: "created" }]);
      const [leader, ...others] = shipsOf(world);
      expect(leader?.role).toBe(leaderRole);
      // `_setFuel`: full at home, where an outbound pack is too.
      expect(leader?.fuel).toBe(70);
      expect(CARGO_KINDS[leader?.cargoKind ?? -1]).toBe("unset");
      expect(leader?.cargo).toBe(0);
      for (const ship of others) expect(ASSISTANTS).toContain(ship.role);
      for (const ship of shipsOf(world)) {
        expectLaunched(ship);
        expect(ship.homeSystem).toBe(system.systemIndex);
        expect(ship.destinationSystem).toBe(
          route === "local" ? system.systemIndex : 55,
        );
      }
    },
  );

  it("should launch each ship of a pack by itself, so from the same place but for its own step", () => {
    // Arrange
    const world = createWorld(SEED);

    // Act
    fireOnce(world, factsForcing({ outgoing: ["pirateHeavyPacks"] }));

    // Assert: `_repositionForLaunch` is called on one ship at a time.
    const ships = shipsOf(world);
    expect(ships.length).toBeGreaterThan(2);
    const rng = repopStream(SEED, 1, HEAVY_GATE, "location");
    expect(ships.map(({ position }) => position)).toEqual(
      ships.map(
        ({ specKey }) =>
          repositionForLaunch(layout, [topSpeedOf(specKey)], rng)[0]?.position,
      ),
    );
  });

  it("should bring no escorts for a leader whose hull has them, and need no room for them", () => {
    // Arrange: a seed whose heavy pack is led by such a hull, in a world with
    // room for exactly the leader and the fighters.
    const facts = factsForcing({ outgoing: ["pirateHeavyPacks"] });
    const seed = firstSeed((candidate) => {
      const [leader] =
        planForGate(facts, candidate, 1, HEAVY_GATE)?.ships ?? [];
      const hull = facts.records.find(({ key }) => key === leader?.recordKey);
      return hull !== undefined && hull.escortRoles !== null;
    });
    const size = planForGate(facts, seed, 1, HEAVY_GATE)?.ships.length ?? 0;
    const world = createWorld(seed);
    addFillers(world, REPOPULATION_ENTITY_LIMIT - size);

    // Act
    const gates = fireOnce(world, facts);

    // Assert
    expect(gates).toEqual([{ gate: HEAVY_GATE, outcome: "created" }]);
    const pack = shipsOf(world).slice(-size);
    expect(pack[0]?.role).toBe("pirate-heavy-freighter");
    for (const ship of pack.slice(1)) expect(ASSISTANTS).toContain(ship.role);
    for (const ship of pack) expect(ship.ownerId).toBe(NO_ENTITY);
  });

  it("should still bring escorts for that leader at the wormhole", () => {
    // Arrange
    const facts = factsForcing({});

    // Act: gate 7 is the remote heavy pack.
    const escorted = plansOf(facts, 7, 50).filter((ships) =>
      ships.some(({ escortSlot }) => escortSlot !== null),
    );

    // Assert
    expect(escorted.length).toBeGreaterThan(0);
  });
});

describe("repopulate's Aegis raiders", () => {
  it("should launch 3 to 7 strong from the planet, as one list from the last to the first", () => {
    // Arrange
    const world = createWorld(SEED);

    // Act
    fireOnce(world, anarchy());

    // Assert
    const raiders = shipsOf(world);
    expect(raiders.length).toBeGreaterThanOrEqual(3);
    expect(raiders.length).toBeLessThanOrEqual(7);
    for (const raider of raiders) {
      expect(raider.role).toBe("pirate-aegis-raider");
      expectLaunched(raider);
    }
    const poses = repositionForLaunch(
      layout,
      raiders.map(({ specKey }) => topSpeedOf(specKey)),
      repopStream(SEED, 1, RAIDER_GATE, "location"),
    );
    expect(raiders.map(({ position }) => position)).toEqual(
      poses.map(({ position }) => position),
    );
  });

  it("should come in every number from 3 to 7", () => {
    // Act
    const sizes = new Set(
      plansOf(anarchy(), RAIDER_GATE, 200).map((ships) => ships.length),
    );

    // Assert
    expect([...sizes].sort()).toEqual([3, 4, 5, 6, 7]);
  });

  it("should fly a raider's tree in one group with no leader", () => {
    // Arrange
    const world = createWorld(SEED);

    // Act
    fireOnce(world, anarchy());

    // Assert
    const raiders = shipsOf(world);
    const [first] = raiders;
    expect(raiders.length).toBeGreaterThan(0);
    for (const raider of raiders) {
      expect(String(raider.ai?.params["tree"])).toMatch(
        /^pirate-aegis-raider-/,
      );
      expect(raider.groupId).toBe(first?.id);
      expect(raider.ownerId).toBe(NO_ENTITY);
    }
    expect(world.groups).toEqual([
      { id: first?.id, leader: first?.id, addedAsGroup: true },
    ]);
  });

  it("should have a raider's bounty, beam lasers, skill, injector and full fuel", () => {
    // Arrange: hulls that bring neither an injector nor fuel of their own.
    const facts = withHulls(anarchy(), { hasFuelInjection: 0, fuel: 20 });

    // Act
    const raiders = plansOf(facts, RAIDER_GATE, 100).flat();

    // Assert: 50 + government + floor(r * 36); level 2.7 is a beam laser
    // fore, with one aft seven times in ten (oolite-populator.js:2217-2273).
    expect(raiders.length).toBeGreaterThan(300);
    const bounties = raiders.map(({ bounty }) => bounty);
    expect(Math.min(...bounties)).toBe(50);
    expect(Math.max(...bounties)).toBe(85);
    for (const raider of raiders) {
      expect(raider.weaponTypes.fore).toBe("EQ_WEAPON_BEAM_LASER");
      expect(raider.injector).toBe(true);
      expect(raider.fuel).toBe(70);
    }
    const aft = raiders.filter(
      ({ weaponTypes }) => weaponTypes.aft === "EQ_WEAPON_BEAM_LASER",
    );
    expect(aft.length / raiders.length).toBeGreaterThan(0.6);
    expect(aft.length / raiders.length).toBeLessThan(0.8);
    // Three steps of a random share of the way to 4.99 from a mean of 0.
    const mean =
      raiders.reduce((sum, { accuracy }) => sum + accuracy, 0) / raiders.length;
    expect(mean).toBeGreaterThan(4);
  });

  it("should leave a hull that sets its own weapons as it is", () => {
    // Arrange
    const facts = withHulls(anarchy(), {
      autoWeapons: 0,
      hasFuelInjection: 0,
      fuel: 20,
    });

    // Act
    const raiders = plansOf(facts, RAIDER_GATE, 20).flat();

    // Assert
    expect(raiders.length).toBeGreaterThan(0);
    for (const raider of raiders) {
      expect(raider.weaponTypes.fore).toBeNull();
      expect(raider.injector).toBe(false);
      expect(raider.fuel).toBe(20);
      expect(raider.bounty).toBeGreaterThanOrEqual(50);
    }
  });

  it("should launch however many of them already fly", () => {
    // Arrange
    const world = createWorld(SEED);
    addFillers(world, 50, "pirate-aegis-raider");

    // Act
    const gates = fireOnce(world, anarchy());

    // Assert
    expect(gates).toEqual([{ gate: RAIDER_GATE, outcome: "created" }]);
  });

  // oolite-populator.js:333-340.
  it.each([
    [0, 7, true],
    [0, 8, false],
    [1, 7, false],
  ])(
    "should roll in government %i at tech level %i: %s",
    (government, techlevel, rolls) => {
      // Act
      const { outgoing } = repopulatorRates({
        ...factsForcing({}).system,
        government,
        techlevel,
      });

      // Assert
      expect(outgoing.pirateAegisRaiders > 0).toBe(rolls);
    },
  );
});

// Helpers

/** An anarchy's facts with its raiders' gate forced. */
function anarchy(): RepopulationFacts {
  const facts = factsForcing(RAIDERS);
  return {
    ...facts,
    system: { ...facts.system, government: 0, techlevel: 7 },
  };
}

/** `facts` with every hull changed by `change`. */
function withHulls(
  facts: RepopulationFacts,
  change: Partial<RepopulationFacts["records"][number]>,
): RepopulationFacts {
  return {
    ...facts,
    records: facts.records.map((record) => ({ ...record, ...change })),
  };
}

/** The ships gate `gate` plans in each of the rolls 1 to `rolls`. */
function plansOf(
  facts: RepopulationFacts,
  gate: number,
  rolls: number,
): readonly (readonly PlannedPopShip[])[] {
  return Array.from(
    { length: rolls },
    (_, roll) => planForGate(facts, SEED, roll + 1, gate)?.ships ?? [],
  );
}

/** The first world seed `suits` accepts. */
function firstSeed(suits: (seed: number) => boolean): number {
  for (let seed = 1; seed < 1000; seed += 1) {
    if (suits(seed)) return seed;
  }
  throw new Error("no seed suits");
}

/** Add `count` ships of primary role `role` far from the planet. */
function addFillers(world: World, count: number, role = "filler"): void {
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

function shipsOf(world: World): readonly Entity[] {
  return world.store.live.filter(({ kind }) => kind === "ship");
}

/** The height of `position` over the main planet's surface, in metres. */
function surfaceHeight(position: Vec3): number {
  return length(sub(position, layout.planet.position)) - layout.planet.radius;
}

/** The top speed of the hull `specKey`, from the compiled records. */
function topSpeedOf(specKey: string): number {
  const stats = flight.find((row) => row.specKey === specKey);
  if (stats === undefined) throw new Error(`no flight record for ${specKey}`);
  return stats.maxFlightSpeed;
}

/** That `ship` is 250 m up, nose out, at rest but for its drift out. */
function expectLaunched(ship: Entity): void {
  expect(surfaceHeight(ship.position)).toBeCloseTo(250, 6);
  const out = normalizeVec(sub(ship.position, layout.planet.position));
  const nose = rotate(ship.orientation, vec(0, 0, -1));
  expect(length(sub(nose, out))).toBeLessThan(1e-3);
  const drift = scale(nose, topSpeedOf(ship.specKey));
  expect(length(sub(ship.velocity, drift))).toBeLessThan(1e-6);
  expect(ship.speed).toBe(0);
}
