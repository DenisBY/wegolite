// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The escape capsule and the player's doppelganger as plain ships (Phase 27
 * plan 27-08; D-08, D-09; PITFALLS pitfall 21).
 *
 * D-08: a capsule is an ordinary ship entity (kind "ship"), not a new entity
 * kind or a pod: it carries the role `escape-capsule`, Oolite's CLASS_CARGO
 * (`shipdata.plist:2126`), one unit of `slaves` as its pod contents and its
 * crew record (FOUND-21), with the radius, energy and heat insulation of the
 * compiled `escape-capsule` record. D-09: the `cobra3-player` record exists for
 * the player's abandoned hull. Both must spawn through the ordinary path and
 * round-trip through the version 6 world snapshot with an equal hash, and
 * neither may be drawn by the ordinary populator: Phase 32 spawns them, not
 * the system population.
 */

import { readFileSync } from "node:fs";

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { NpcShipCatalogueSchema } from "../../../src/content/schemas/ship-npc.js";
import type { NpcShip } from "../../../src/content/types.js";
import { marketSeedForSystem } from "../../../src/sim/economy/market.js";
import { identity, vec } from "../../../src/sim/math.js";
import { worldSeedFor } from "../../../src/sim/rng.js";
import { crewHashText } from "../../../src/sim/world/crew.js";
import type { CrewRecord } from "../../../src/sim/world/crew.js";
import type { Entity, SpawnInit } from "../../../src/sim/world/entity.js";
import { deriveSystemLayout } from "../../../src/sim/world/layout.js";
import {
  MAX_CREW_INSURANCE,
  MAX_CREW_LEGAL_STATUS,
  MAX_CREW_SEED_BYTE,
  MAX_SYSTEM_INDEX,
} from "../../../src/sim/world/limits.js";
import { buildNeighbourhood } from "../../../src/sim/world/neighbourhood.js";
import { isScanClass } from "../../../src/sim/world/populate.js";
import { systemFactsFrom } from "../../../src/sim/world/population/plan.js";
import { populateSystemWorld } from "../../../src/sim/world/population/spawn.js";
import {
  serializeEntity,
  serializeWorldSection,
} from "../../../src/sim/world/serialize.js";
import {
  parseWorldSnapshot,
  restoreWorld,
  snapshotWorld,
} from "../../../src/sim/world/snapshot.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { laveFixture } from "../../helpers/lave.js";
import {
  committedPopulationRecords,
  factsFromFixture,
  galaxySystems,
  loadPopulationFixture,
} from "../../helpers/population-fixtures.js";
import { stationSpecOf } from "../../helpers/stations.js";

const CATALOGUE: readonly NpcShip[] = NpcShipCatalogueSchema.parse(
  JSON.parse(
    readFileSync(
      new URL("../../../src/content/generated/ships-npc.json", import.meta.url),
      "utf8",
    ),
  ),
);

const CAPSULE = recordOf("escape-capsule");
const DOPPELGANGER = recordOf("cobra3-player");

/** The keys Phase 32 spawns and the populator must never draw. */
const NEVER_DRAWN = new Set(["escape-capsule", "cobra3-player"]);

/** A rescued trader's crew: seed bytes, origin system, legal status, insurance. */
const CREW: CrewRecord = {
  seed: [12, 200, 7, 0, 255, 99],
  originSystem: 7,
  legalStatus: 64,
  insuranceCredits: 250,
};

/** Any valid crew record (FOUND-21's bounds). */
const crewArb: fc.Arbitrary<CrewRecord> = fc.record({
  seed: fc.tuple(
    seedByte(),
    seedByte(),
    seedByte(),
    seedByte(),
    seedByte(),
    seedByte(),
  ),
  originSystem: fc.integer({ min: 0, max: MAX_SYSTEM_INDEX }),
  legalStatus: fc.integer({ min: 0, max: MAX_CREW_LEGAL_STATUS }),
  insuranceCredits: fc.integer({ min: 0, max: MAX_CREW_INSURANCE }),
});

describe("the escape-capsule record as a plain ship (D-08)", () => {
  it("should spawn as a CLASS_CARGO ship carrying one slave pod, its crew and the record's figures", () => {
    // Arrange
    const world = createWorld(0x2708);

    // Act
    const capsule = spawnOk(world, capsuleInit(CREW));

    // Assert
    expect(capsule.kind).toBe("ship");
    expect(capsule.specKey).toBe("escape-capsule");
    expect(capsule.role).toBe("escape-capsule");
    expect(capsule.scanClass).toBe("CLASS_CARGO");
    expect([capsule.podCommodity, capsule.podAmount]).toEqual(["slaves", 1]);
    expect(capsule.crew).toEqual(CREW);
    expect(capsule.radius).toBe(CAPSULE.radius);
    expect(capsule.maxEnergy).toBe(CAPSULE.maxEnergy);
    expect(capsule.heatInsulation).toBe(CAPSULE.heatInsulation);
  });

  it("should hash its crew and, at heat insulation 1, no insulation segment", () => {
    // Arrange
    const world = createWorld(0x2708);

    // Act
    const line = serializeEntity(spawnOk(world, capsuleInit(CREW)));

    // Assert
    expect(CAPSULE.heatInsulation).toBe(1);
    expect(line).toContain(`;crew:${crewHashText(CREW)}`);
    expect(line).not.toMatch(/;ins:/);
  });

  it("should round-trip through the world snapshot to an equal world and hash", () => {
    // Arrange
    const world = createWorld(0x2708);
    spawnOk(world, capsuleInit(CREW));

    // Act
    const restored = roundTrip(world);

    // Assert
    expect(restored.store.live).toEqual(world.store.live);
    expect(serializeWorldSection(restored)).toBe(serializeWorldSection(world));
  });

  it("should round-trip any valid crew with the same crew and hash", () => {
    fc.assert(
      fc.property(crewArb, (crew) => {
        const world = createWorld(0x2708);
        spawnOk(world, capsuleInit(crew));
        const restored = roundTrip(world);
        expect(restored.store.live[0]?.crew).toEqual(crew);
        expect(serializeWorldSection(restored)).toBe(
          serializeWorldSection(world),
        );
      }),
      { seed: 0x2708, numRuns: 200 },
    );
  });
});

describe("the cobra3-player record as a plain ship (D-09)", () => {
  it("should spawn from the record and round-trip to an equal world and hash", () => {
    // Arrange
    const world = createWorld(0x2709);

    // Act
    const ship = spawnOk(world, { ...baseInit(DOPPELGANGER), role: "player" });
    const restored = roundTrip(world);

    // Assert
    expect(ship.specKey).toBe("cobra3-player");
    expect(ship.radius).toBe(DOPPELGANGER.radius);
    expect(ship.maxEnergy).toBe(DOPPELGANGER.maxEnergy);
    expect(restored.store.live).toEqual(world.store.live);
    expect(serializeWorldSection(restored)).toBe(serializeWorldSection(world));
  });

  it("should keep no model or GLB on the entity (the sim never loads a model)", () => {
    // Arrange
    const world = createWorld(0x2709);

    // Act
    const ship = spawnOk(world, baseInit(DOPPELGANGER));

    // Assert
    expect(DOPPELGANGER.glb).toBe("models/cobra3-player.glb");
    expect(Object.keys(ship).filter((key) => /model|glb/i.test(key))).toEqual(
      [],
    );
  });
});

describe("populateSystemWorld never draws either record", () => {
  const records = committedPopulationRecords();

  it("should be offered both keys, so the checks below are not vacuous", () => {
    expect(records.map((record) => record.key)).toEqual(
      expect.arrayContaining([...NEVER_DRAWN]),
    );
  });

  it("should spawn neither in Lave over 20 seeds", () => {
    // Arrange
    const { layout } = laveFixture();
    const facts = factsFromFixture(loadPopulationFixture("g0-s7-seed1"));
    let ships = 0;

    for (let seed = 1; seed <= 20; seed += 1) {
      // Act
      const world = createWorld(seed);
      populateSystemWorld(world, layout, facts, records);
      ships += world.store.live.length;

      // Assert
      expect(drawnNeverDrawn(world), `seed ${String(seed)}`).toEqual([]);
    }
    expect(ships).toBeGreaterThan(0);
  });

  it("should spawn neither in the first system of each of the eight galaxies", () => {
    let ships = 0;
    for (let galaxy = 0; galaxy < 8; galaxy += 1) {
      // Arrange
      const content = galaxySystems(galaxy);
      const system = content[0];
      if (system === undefined) {
        throw new Error(`no system in galaxy ${String(galaxy)}`);
      }
      const layout = deriveSystemLayout(system, stationSpecOf(system.station));
      const facts = systemFactsFrom(
        system,
        buildNeighbourhood(content, system.systemIndex),
        layout,
      );
      const world = createWorld(
        worldSeedFor(marketSeedForSystem(system.id), 1),
      );

      // Act
      populateSystemWorld(world, layout, facts, records);
      ships += world.store.live.length;

      // Assert
      expect(drawnNeverDrawn(world), system.id).toEqual([]);
    }
    expect(ships).toBeGreaterThan(0);
  });
});

// Helpers

function recordOf(key: string): NpcShip {
  const record = CATALOGUE.find((candidate) => candidate.key === key);
  if (record === undefined) throw new Error(`no compiled record "${key}"`);
  return record;
}

function seedByte(): fc.Arbitrary<number> {
  return fc.integer({ min: 0, max: MAX_CREW_SEED_BYTE });
}

/** The spawn fields every record gives: key, scan class, radius, energy, speed, insulation. */
function baseInit(record: NpcShip): SpawnInit {
  return {
    kind: "ship",
    specKey: record.key,
    scanClass: scanClassOf(record),
    position: vec(1_000, -200, 300),
    orientation: identity(),
    radius: record.radius,
    speed: record.maxFlightSpeed,
    maxEnergy: record.maxEnergy,
    energyRechargeRate: record.energyRechargeRate,
    heatInsulation: record.heatInsulation,
  };
}

/** The record's scan class, refused when it is not one the sim knows. */
function scanClassOf(record: NpcShip): SpawnInit["scanClass"] {
  if (!isScanClass(record.scanClass)) {
    throw new Error(`"${record.key}" has scan class ${record.scanClass}`);
  }
  return record.scanClass;
}

/** A capsule as D-08 spawns it, with `crew` aboard. */
function capsuleInit(crew: CrewRecord): SpawnInit {
  return {
    ...baseInit(CAPSULE),
    scanClass: "CLASS_CARGO",
    role: "escape-capsule",
    podCommodity: "slaves",
    podAmount: 1,
    crew,
  };
}

function spawnOk(world: World, init: SpawnInit): Entity {
  const result = spawnEntity(world, init, 3);
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

/** Snapshot, through JSON text, then parse and restore. */
function roundTrip(world: World): World {
  const text = JSON.stringify(snapshotWorld(world));
  return restoreWorld(parseWorldSnapshot(JSON.parse(text) as unknown));
}

/** The spec keys of `world`'s ships that the populator must never draw. */
function drawnNeverDrawn(world: World): string[] {
  return world.store.live
    .map((entity) => entity.specKey)
    .filter((key) => NEVER_DRAWN.has(key));
}
