// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The heat insulation of populated NPC ships (Phase 30, D-05, D-12): the
 * courier's 6 (`oolite-populator.js:1467`) and `makeSunSkimmer`'s
 * `1000 / maxFlightSpeed + 1` (`Universe.m:8062-8071`), for a trader the
 * station launches with a sunskim hull (`StationEntity.m:1237`) and for an
 * arriving trader with such a hull within a scanner range of the witchpoint
 * (`Universe.m:2676-2690`). The expectations come from those lines: the three
 * sunskim hulls fly 300 m/s, so C's float arithmetic gives
 * `(float)((float)(1000 / 300.0f) + 1)`, 4.3333330154418945.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { length, sub } from "../../../../src/sim/math.js";
import { createRngState, rngNext } from "../../../../src/sim/rng.js";
import type { RngState } from "../../../../src/sim/rng.js";
import type { Entity } from "../../../../src/sim/world/entity.js";
import { MAX_HEAT_INSULATION } from "../../../../src/sim/world/limits.js";
import {
  buildGroup,
  planSystemGroups,
} from "../../../../src/sim/world/population/groups.js";
import type {
  GroupPlan,
  PopulationRecord,
} from "../../../../src/sim/world/population/groups.js";
import type { SystemFacts } from "../../../../src/sim/world/population/plan.js";
import {
  buildTrafficLaunchShip,
  spawnPlannedGroups,
} from "../../../../src/sim/world/population/spawn.js";
import {
  countDrawSource,
  populationDraws,
  populationStream,
} from "../../../../src/sim/world/population/streams.js";
import type {
  PopulationDraws,
  PopulationTag,
} from "../../../../src/sim/world/population/streams.js";
import { POPULATOR_ENTRIES } from "../../../../src/sim/world/population/table.js";
import type { PopulatorEntry } from "../../../../src/sim/world/population/table.js";
import { serializeEntity } from "../../../../src/sim/world/serialize.js";
import { createWorld } from "../../../../src/sim/world/world.js";
import type { World } from "../../../../src/sim/world/world.js";
import {
  committedPopulationRecords,
  factsFromFixture,
  loadPopulationFixture,
} from "../../../helpers/population-fixtures.js";
import { laveFixture } from "../../../helpers/lave.js";

const { layout } = laveFixture();
const RECORDS = committedPopulationRecords();
const LAVE: SystemFacts = factsFromFixture(
  loadPopulationFixture("g0-s7-seed1"),
);

/** `(float)((float)(1000 / 300.0f) + 1)`: the sunskim hulls' 300 m/s. */
const SUNSKIMMER_AT_300 = 4.3333330154418945;
const COURIER_INSULATION = 6;
const SEEDS = Array.from({ length: 120 }, (_, i) => i + 1);

function entryOf(builder: PopulatorEntry["builder"]): PopulatorEntry {
  const entry = POPULATOR_ENTRIES.find((each) => each.builder === builder);
  if (entry === undefined) throw new Error(`no ${String(builder)} entry`);
  return entry;
}

const FREIGHTER = entryOf("freighter");
const COURIER_ENTRIES = [entryOf("courierShort"), entryOf("courierLong")];

function hasRole(record: PopulationRecord, role: string): boolean {
  return record.roles.some(
    (token) => token === role || token.startsWith(`${role}(`),
  );
}

const SUNSKIM_KEYS = new Set(
  RECORDS.filter((record) => hasRole(record, "sunskim-trader")).map(
    (record) => record.key,
  ),
);

/** The group's own draws with the `sunskim` tag answered by `sunskim`. */
function withSunskim(
  seed: number,
  entry: PopulatorEntry,
  sunskim: number,
): PopulationDraws {
  const real = populationDraws(seed, entry.ordinal, 0);
  return {
    next: (tag: PopulationTag) =>
      tag === "sunskim" ? sunskim : real.next(tag),
    nextU32: (tag: PopulationTag) => real.nextU32(tag),
  };
}

/** A station launch of the freighter entry whose station draw picks a sunskim hull. */
function launchedSunskimmer(
  seed: number,
  records: readonly PopulationRecord[],
): GroupPlan {
  return buildGroup(FREIGHTER, LAVE, records, withSunskim(seed, FREIGHTER, 0), {
    groupIndex: 0,
    arriving: false,
  });
}

/** The records with every sunskim hull flying `speed`. */
function sunskimHullsAt(speed: number): readonly PopulationRecord[] {
  return RECORDS.map((record) =>
    SUNSKIM_KEYS.has(record.key)
      ? { ...record, maxFlightSpeed: speed }
      : record,
  );
}

/** The group's spawned ships in plan order. */
function spawnGroup(
  world: World,
  plan: GroupPlan,
  records: readonly PopulationRecord[],
  stream?: (
    tag: "location" | "scatter" | "orient" | "cargo" | "sunskim",
  ) => RngState,
): readonly Entity[] {
  const firstId = world.store.nextId;
  const result = spawnPlannedGroups(
    world,
    layout,
    [plan],
    records,
    stream === undefined
      ? {}
      : {
          repopulated: {
            stream,
            entry: { kind: "wormhole", centre: layout.witchpoint.position },
          },
        },
  );
  expect(result.spawnedGroups).toBe(1);
  return plan.ships.map((_, i) => {
    const entity = world.store.get(firstId + i);
    if (entity === undefined) throw new Error(`ship ${String(i)} missing`);
    return entity;
  });
}

function nearWitchpoint(entity: Entity): boolean {
  return (
    length(sub(entity.position, layout.witchpoint.position)) <=
    layout.scannerRange
  );
}

/** The first seed whose `sunskim` stream starts below, or at and above, a quarter. */
function sunskimSeed(below: boolean): number {
  for (let seed = 1; seed < 10_000; seed += 1) {
    if (rngNext(createRngState(seed)) < 0.25 === below) return seed;
  }
  throw new Error("no seed");
}

describe("the courier's insulation (oolite-populator.js:1467)", () => {
  it("should give every courier's mother ship 6 and leave its escorts without the write", () => {
    let mothers = 0;
    let escorts = 0;
    for (const entry of COURIER_ENTRIES) {
      for (const arriving of [true, false]) {
        for (const seed of SEEDS) {
          // Act
          const { ships } = buildGroup(
            entry,
            LAVE,
            RECORDS,
            populationDraws(seed, entry.ordinal, 0),
            { groupIndex: 0, arriving },
          );

          // Assert
          const [mother, ...rest] = ships;
          if (mother === undefined) continue;
          mothers += 1;
          expect(mother.heatInsulation).toBe(COURIER_INSULATION);
          for (const escort of rest) {
            escorts += 1;
            expect(escort).not.toHaveProperty("heatInsulation");
          }
        }
      }
    }
    expect(mothers).toBe(COURIER_ENTRIES.length * 2 * SEEDS.length);
    expect(escorts).toBeGreaterThan(0);
  });

  it("should spawn the courier with insulation 6 in the world text and its escorts with 1", () => {
    let escorts = 0;
    for (const seed of SEEDS.slice(0, 40)) {
      // Arrange
      const entry = COURIER_ENTRIES[0] as PopulatorEntry;
      const plan = buildGroup(
        entry,
        LAVE,
        RECORDS,
        populationDraws(seed, entry.ordinal, 0),
        { groupIndex: 0 },
      );

      // Act
      const [mother, ...rest] = spawnGroup(createWorld(seed), plan, RECORDS);

      // Assert
      expect(mother?.heatInsulation).toBe(COURIER_INSULATION);
      expect(serializeEntity(mother as Entity)).toContain(";ins:6");
      for (const escort of rest) {
        escorts += 1;
        expect(escort.heatInsulation).toBe(1);
        expect(serializeEntity(escort)).not.toContain("ins:");
      }
    }
    expect(escorts).toBeGreaterThan(0);
  });

  it("should keep the courier's 6 when the station makes its fallback trader a sun-skimmer", () => {
    // Arrange: without a `trader-courier` hull the courier is a `trader`
    // (`oolite-populator.js:1463`), which the station's draw can make a
    // sun-skimmer; the script's 6 comes after.
    const noCourier = RECORDS.map((record) => ({
      ...record,
      roles: record.roles.filter(
        (token) => !token.startsWith("trader-courier"),
      ),
    }));
    const entry = COURIER_ENTRIES[0] as PopulatorEntry;

    // Act
    const { ships } = buildGroup(
      entry,
      LAVE,
      noCourier,
      withSunskim(1, entry, 0),
      { groupIndex: 0, arriving: false },
    );

    // Assert
    expect(SUNSKIM_KEYS.has(ships[0]?.recordKey ?? "")).toBe(true);
    expect(ships[0]?.heatInsulation).toBe(COURIER_INSULATION);
  });
});

describe("the launched sun-skimmer's insulation (Universe.m:8062-8071)", () => {
  it("should give a trader the station makes a sun-skimmer 1000 / 300 + 1 as a float32", () => {
    for (const seed of SEEDS.slice(0, 20)) {
      // Act
      const { ships } = launchedSunskimmer(seed, RECORDS);

      // Assert
      expect(SUNSKIM_KEYS.has(ships[0]?.recordKey ?? "")).toBe(true);
      expect(ships[0]?.heatInsulation).toBe(SUNSKIMMER_AT_300);
    }
  });

  it("should derive the value from the hull's top speed: 5 for a made-up hull of 250 m/s", () => {
    // Act
    const { ships } = launchedSunskimmer(1, sunskimHullsAt(250));

    // Assert
    expect(ships[0]?.heatInsulation).toBe(5);
  });

  it("should write nothing for a hull whose top speed is 0 or not a number", () => {
    for (const speed of [0, -300, Number.NaN, Number.POSITIVE_INFINITY]) {
      // Act
      const { ships } = launchedSunskimmer(1, sunskimHullsAt(speed));

      // Assert
      expect(ships[0]?.switchedAi, String(speed)).toBe("oolite-traderAI.js");
      expect(ships[0], String(speed)).not.toHaveProperty("heatInsulation");
    }
  });

  it("should leave a launched trader that the draw does not make a sun-skimmer without the write", () => {
    // Act
    const { ships } = buildGroup(
      FREIGHTER,
      LAVE,
      RECORDS,
      withSunskim(1, FREIGHTER, 0.5),
      { groupIndex: 0, arriving: false },
    );

    // Assert
    expect(ships.length).toBeGreaterThan(0);
    for (const ship of ships) expect(ship).not.toHaveProperty("heatInsulation");
  });

  it("should hand the value to the traffic launch's spawn", () => {
    // Arrange
    const plan = launchedSunskimmer(1, RECORDS);

    // Act
    const launch = buildTrafficLaunchShip(
      plan,
      0,
      { records: RECORDS, autoAi: new Map() },
      createRngState(1),
      0,
      { ownerId: 0, groupId: 0 },
    );

    // Assert
    expect(launch?.init.heatInsulation).toBe(SUNSKIMMER_AT_300);
  });

  it("should keep the insulation finite, at least 1 and in the entity's bounds for any top speed", () => {
    fc.assert(
      fc.property(fc.double(), (speed) => {
        const insulation = launchedSunskimmer(1, sunskimHullsAt(speed)).ships[0]
          ?.heatInsulation;
        if (insulation === undefined) return;
        expect(Number.isFinite(insulation)).toBe(true);
        expect(insulation).toBeGreaterThanOrEqual(1);
        expect(insulation).toBeLessThanOrEqual(MAX_HEAT_INSULATION);
      }),
    );
  });
});

describe("the arriving sun-skimmer's insulation (Universe.m:2676-2690)", () => {
  /** The freighter of `seed` sent to the witchpoint, as a witchpoint-bound freighter is. */
  function arrivingFreighter(seed: number, records = RECORDS): GroupPlan {
    const plan = buildGroup(
      FREIGHTER,
      LAVE,
      records,
      populationDraws(seed, FREIGHTER.ordinal, 0),
      { groupIndex: 0 },
    );
    return { ...plan, location: "WITCHPOINT" };
  }

  it("should make a sunskim-hulled trader within scanner range a sun-skimmer when its sunskim draw is below a quarter", () => {
    let raised = 0;
    let kept = 0;
    for (const seed of SEEDS) {
      // Arrange
      const plan = arrivingFreighter(seed);

      // Act
      const [mother] = spawnGroup(createWorld(seed), plan, RECORDS);

      // Assert
      if (mother === undefined) continue;
      const candidate =
        plan.ships[0]?.role === "trader" &&
        SUNSKIM_KEYS.has(mother.specKey) &&
        nearWitchpoint(mother);
      const draw = rngNext(
        populationStream(seed, FREIGHTER.ordinal, 0, "sunskim"),
      );
      const expected = candidate && draw < 0.25 ? SUNSKIMMER_AT_300 : 1;
      expect(mother.heatInsulation, `seed ${String(seed)}`).toBe(expected);
      if (expected === 1 && candidate) kept += 1;
      if (expected !== 1) raised += 1;
    }
    expect(raised).toBeGreaterThan(0);
    expect(kept).toBeGreaterThan(0);
  });

  it("should leave a trader beyond scanner range of the witchpoint at 1", () => {
    let far = 0;
    for (const seed of SEEDS) {
      // Arrange: the freighter's own lane position.
      const plan = { ...arrivingFreighter(seed), location: FREIGHTER.location };

      // Act
      const ships = spawnGroup(createWorld(seed), plan, RECORDS);

      // Assert
      for (const ship of ships) {
        if (nearWitchpoint(ship)) continue;
        far += 1;
        expect(ship.heatInsulation).toBe(1);
      }
    }
    expect(far).toBeGreaterThan(0);
  });

  it("should change nothing else of the group with another seed of the sunskim stream", () => {
    let compared = 0;
    for (const seed of SEEDS) {
      // Arrange: a repopulated arrival at the witchpoint, with the sunskim
      // stream starting below a quarter in one run and above it in the other.
      const plan = arrivingFreighter(seed);
      const mother = plan.ships[0];
      const hull = RECORDS.find(({ key }) => key === mother?.recordKey);
      if (mother?.role !== "trader" || hull === undefined) continue;
      if (!hasRole(hull, "sunskim-trader")) continue;
      const streams =
        (sunskim: number) =>
        (tag: "location" | "scatter" | "orient" | "cargo" | "sunskim") =>
          tag === "sunskim"
            ? createRngState(sunskim)
            : populationStream(seed, FREIGHTER.ordinal, 0, tag);

      // Act
      const yes = spawnGroup(
        createWorld(seed),
        plan,
        RECORDS,
        streams(sunskimSeed(true)),
      );
      const no = spawnGroup(
        createWorld(seed),
        plan,
        RECORDS,
        streams(sunskimSeed(false)),
      );

      // Assert
      if (!nearWitchpoint(yes[0] as Entity)) continue;
      compared += 1;
      expect(yes[0]?.heatInsulation).toBe(SUNSKIMMER_AT_300);
      expect(no[0]?.heatInsulation).toBe(1);
      const rest = (ships: readonly Entity[]) =>
        ships.map((ship) => ({ ...ship, heatInsulation: 0 }));
      expect(rest(yes)).toEqual(rest(no));
    }
    expect(compared).toBeGreaterThan(0);
  });

  it("should never lower a higher insulation: a fallback courier arriving as a sun-skimmer keeps 6", () => {
    // Arrange: without `trader-courier` hulls the courier is a `trader` that
    // arrives with the courier's 6 already written.
    const noCourier = RECORDS.map((record) => ({
      ...record,
      roles: record.roles.filter(
        (token) => !token.startsWith("trader-courier"),
      ),
    }));
    const entry = COURIER_ENTRIES[0] as PopulatorEntry;
    let checked = 0;
    for (const seed of SEEDS) {
      const plan: GroupPlan = {
        ...buildGroup(
          entry,
          LAVE,
          noCourier,
          populationDraws(seed, entry.ordinal, 0),
          { groupIndex: 0 },
        ),
        location: "WITCHPOINT",
      };
      if (!SUNSKIM_KEYS.has(plan.ships[0]?.recordKey ?? "")) continue;

      // Act
      const [mother] = spawnGroup(createWorld(seed), plan, noCourier, (tag) =>
        tag === "sunskim"
          ? createRngState(sunskimSeed(true))
          : populationStream(seed, entry.ordinal, 0, tag),
      );

      // Assert
      if (mother === undefined || !nearWitchpoint(mother)) continue;
      checked += 1;
      expect(mother.heatInsulation).toBe(COURIER_INSULATION);
    }
    expect(checked).toBeGreaterThan(0);
  });
});

describe("the ships without either write", () => {
  it("should plan the member for the couriers' mother ships alone in the initial population", () => {
    let couriers = 0;
    for (const seed of SEEDS.slice(0, 20)) {
      // Act
      const plans = planSystemGroups(LAVE, RECORDS, {
        counts: countDrawSource(seed),
        group: (ordinal, groupIndex) =>
          populationDraws(seed, ordinal, groupIndex),
      });

      // Assert
      for (const plan of plans) {
        const courier = COURIER_ENTRIES.some(
          ({ ordinal }) => ordinal === plan.ordinal,
        );
        plan.ships.forEach((ship, i) => {
          if (courier && i === 0) {
            couriers += 1;
            expect(ship.heatInsulation).toBe(COURIER_INSULATION);
          } else {
            expect(ship).not.toHaveProperty("heatInsulation");
          }
        });
      }
    }
    expect(couriers).toBeGreaterThan(0);
  });
});
