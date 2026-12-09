// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Police ships and light bounty hunters get their priority trees at spawn
 * (Phase 25, plan 25-15, AI-04, AI-05).
 *
 * Each group is planned by its own builder (`population/police.ts`, the ports
 * of `oolite-populator.js:1578-1590` and `:2052-2123`) and spawned with the
 * committed `autoAImap.plist` table, as ordinary play does. The expected values
 * are Oolite's:
 *
 * - `autoAImap.plist`: `police`, `interceptor` and `wingman` fly
 *   `oolite-policeAI.js`, `hunter` flies `oolite-bountyHunterAI.js`, and
 *   `hunter-medium` and `hunter-heavy` fly `oolite-bountyHunterLeaderAI.js`,
 *   which is not ported (D9), so those stay inert;
 * - `oolite-policeAI.js:39-56`: the tree by primary role (the station patrol,
 *   the witchpoint wing, every other role the space-lane tree);
 * - `oolite-populator.js:2094`, `:2111`: the station patrol and every
 *   interceptor of a witchpoint wing take 16 escorts (`maxEscorts = 16`);
 * - `configurationAppointGroupLeader` (`oolite-priorityai.js:4747-4767`): the
 *   leader of a police group takes the script's leader role, `police` for the
 *   space lane (`oolite-policeAI.js:52`), `police-witchpoint-patrol` for the
 *   wing. Here the group is born with its founder as leader, so the
 *   appointment never runs; the role it would write is the one the leader has
 *   already, because `newShipWithRole:` makes every interceptor a `police` ship
 *   (`Universe.m:3652-3655`) and the wing's builder writes the wing's role on
 *   every ship (`oolite-populator.js:2110`). Every police hull of the
 *   catalogue either has no hyperspace motor (`viper`) or all of a group's
 *   ships have one (`viper-interceptor`), so Oolite's leader is the first ship,
 *   as here.
 */

import { describe, expect, it } from "vitest";

import { maxEscorts } from "../../../../src/sim/ai/priority/state.js";
import type { Entity } from "../../../../src/sim/world/entity.js";
import type {
  GroupPlan,
  PlannedPopShip,
  PopulationRecord,
} from "../../../../src/sim/world/population/groups.js";
import {
  createPlannedShip,
  finishShips,
} from "../../../../src/sim/world/population/kit.js";
import {
  buildInterceptors,
  buildLightHunter,
  buildPolicePatrol,
  buildStationPatrol,
} from "../../../../src/sim/world/population/police.js";
import type { SystemFacts } from "../../../../src/sim/world/population/plan.js";
import {
  spawnPlannedGroups,
  type AutoAiTable,
} from "../../../../src/sim/world/population/spawn.js";
import type { PopulationDraws } from "../../../../src/sim/world/population/streams.js";
import { POPULATOR_ENTRIES } from "../../../../src/sim/world/population/table.js";
import type { PopulatorBuilderId } from "../../../../src/sim/world/population/table.js";
import { createWorld } from "../../../../src/sim/world/world.js";
import { committedAiTrafficContent } from "../../../helpers/ai-world.js";
import { laveFixture } from "../../../helpers/lave.js";
import {
  committedPopulationRecords,
  factsFromFixture,
  loadPopulationFixture,
} from "../../../helpers/population-fixtures.js";

const lave = laveFixture();
const RECORDS = committedPopulationRecords();
const LAVE_FACTS: SystemFacts = factsFromFixture(
  loadPopulationFixture("g0-s7-seed1"),
);

/**
 * A tech level (the plist value) at which the police callbacks ask for
 * interceptors: `9 + 0.5 * 6 < 13` (`oolite-populator.js:2055`).
 */
const HIGH_TECH_FACTS: SystemFacts = { ...LAVE_FACTS, techlevel: 13 };

/** `p.maxEscorts = 16` (`oolite-populator.js:2094`, `:2111`). */
const PATROL_ESCORTS = 16;

type Builder = (
  facts: SystemFacts,
  records: readonly PopulationRecord[],
  draws: PopulationDraws,
) => readonly PlannedPopShip[];

describe("law ships get their trees at spawn (plan 25-15, AI-04, AI-05)", () => {
  it.each<{
    builder: PopulatorBuilderId;
    build: Builder;
    facts: SystemFacts;
    tree: string;
  }>([
    {
      builder: "policePatrol",
      build: buildPolicePatrol,
      facts: LAVE_FACTS,
      tree: "police",
    },
    {
      builder: "policePatrol",
      build: buildPolicePatrol,
      facts: HIGH_TECH_FACTS,
      tree: "police",
    },
    {
      builder: "stationPatrol",
      build: buildStationPatrol,
      facts: LAVE_FACTS,
      tree: "police-station-patrol",
    },
    {
      builder: "interceptors",
      build: buildInterceptors,
      facts: LAVE_FACTS,
      tree: "police-witchpoint-patrol",
    },
    {
      builder: "lightHunter",
      build: buildLightHunter,
      facts: LAVE_FACTS,
      tree: "hunter",
    },
  ])(
    "should give every ship of a $builder group (tech $facts.techlevel) the $tree tree",
    ({ builder, build, facts, tree }) => {
      // Arrange
      const ships = build(facts, RECORDS, halfDraws());
      expect(ships.length).toBeGreaterThan(0);

      // Act
      const spawned = spawnGroup(builder, ships, autoAi());

      // Assert
      expect(spawned.map(treeOf)).toEqual(ships.map(() => tree));
    },
  );

  it.each(["hunter-medium", "hunter-heavy"])(
    "should leave a ship added as %s without an AI (D9)",
    (role) => {
      // Arrange
      const draft = createPlannedShip(role, RECORDS, 7, halfDraws());
      if (draft === undefined) throw new Error(`no record for ${role}`);

      // Act
      const [spawned] = spawnGroup(
        "lightHunter",
        finishShips([draft]),
        autoAi(),
      );

      // Assert
      expect(spawned?.ai).toBeNull();
    },
  );

  it("should spawn an interceptor patrol as police ships led by its first ship", () => {
    // Arrange: `newShipWithRole:` gives an interceptor the primary role police
    // (`Universe.m:3652-3655`), so the leader role the police script writes
    // (`police`, `oolite-policeAI.js:52`) is the one the leader already has.
    const ships = buildPolicePatrol(HIGH_TECH_FACTS, RECORDS, halfDraws());

    // Act
    const spawned = spawnGroup("policePatrol", ships, autoAi());

    // Assert
    expect(spawned.map((ship) => ship.specKey)).toEqual(
      ships.map(() => "viper-interceptor"),
    );
    expect(spawned.map((ship) => ship.role)).toEqual(ships.map(() => "police"));
    expect(spawned.map((ship) => ship.groupId)).toEqual(
      ships.map(() => spawned[0]?.id),
    );
  });

  it("should give the station patrol and every interceptor of a witchpoint wing 16 escorts", () => {
    // Arrange
    const station = buildStationPatrol(LAVE_FACTS, RECORDS, halfDraws());
    const wing = buildInterceptors(LAVE_FACTS, RECORDS, halfDraws());

    // Act
    const patrol = spawnGroup("stationPatrol", station, autoAi());
    const interceptors = spawnGroup("interceptors", wing, autoAi());

    // Assert
    expect(patrol.map(capacityOf)).toEqual([PATROL_ESCORTS]);
    expect(interceptors.length).toBeGreaterThan(1);
    expect(interceptors.map(capacityOf)).toEqual(
      interceptors.map(() => PATROL_ESCORTS),
    );
    expect(interceptors.map((ship) => ship.role)).toEqual(
      interceptors.map(() => "police-witchpoint-patrol"),
    );
  });

  it("should leave a space-lane patrol's capacity to the patrol-leader rule (no populator write)", () => {
    // Arrange
    const ships = buildPolicePatrol(LAVE_FACTS, RECORDS, halfDraws());

    // Act
    const spawned = spawnGroup("policePatrol", ships, autoAi());

    // Assert: `_addPolicePatrol` writes no `maxEscorts`; the leader of the
    // role police takes 16 at its first offer (`ShipEntity.m:11949-11953`).
    expect(spawned.map(capacityOf)).toEqual(spawned.map(() => 0));
    expect(spawned[0]?.role).toBe("police");
  });

  it("should spawn every law ship inert, with its planned role, without the table", () => {
    // Arrange
    const ships = buildPolicePatrol(HIGH_TECH_FACTS, RECORDS, halfDraws());
    const hunters = buildLightHunter(LAVE_FACTS, RECORDS, halfDraws());

    // Act
    const patrol = spawnGroup("policePatrol", ships);
    const pack = spawnGroup("lightHunter", hunters);

    // Assert
    for (const ship of [...patrol, ...pack]) expect(ship.ai).toBeNull();
    expect(patrol.map((ship) => ship.role)).toEqual(ships.map(() => "police"));
  });
});

// Helpers

/** Draws of 0.5 everywhere, and a `% 11` of 10 for the escort rolls. */
function halfDraws(): PopulationDraws {
  return { next: () => 0.5, nextU32: () => 10 };
}

/** The committed role-to-AI table, as `trafficContent` builds it. */
function autoAi(): AutoAiTable {
  const table = committedAiTrafficContent().ai?.autoAiMap;
  if (table === undefined) throw new Error("no committed AI table");
  return table;
}

/** The registration ordinal of the entry `builder` plans. */
function ordinalOf(builder: PopulatorBuilderId): number {
  const ordinal = POPULATOR_ENTRIES.findIndex(
    (entry) => entry.builder === builder,
  );
  if (ordinal < 0) throw new Error(`no entry for ${builder}`);
  return ordinal;
}

/** Spawn one planned group into a fresh world and return its ships in id order. */
function spawnGroup(
  builder: PopulatorBuilderId,
  ships: GroupPlan["ships"],
  ai?: AutoAiTable,
): readonly Entity[] {
  const world = createWorld(0x5eed);
  const plan: GroupPlan = {
    ordinal: ordinalOf(builder),
    groupIndex: 0,
    location: "LANE_WP",
    remotePack: false,
    system: 7,
    ships,
  };
  const result = spawnPlannedGroups(
    world,
    lave.layout,
    [plan],
    RECORDS,
    ai === undefined ? {} : { ai },
  );
  expect(result.spawnedGroups).toBe(1);
  return world.store.live;
}

function treeOf(entity: Entity | undefined): unknown {
  const ai = entity?.ai;
  return ai === undefined || ai === null ? null : ai.params.tree;
}

function capacityOf(entity: Entity | undefined): number {
  const ai = entity?.ai;
  if (ai === undefined || ai === null) throw new Error("no AI");
  return maxEscorts(ai);
}
