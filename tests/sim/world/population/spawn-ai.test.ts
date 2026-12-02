// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Traders and their escorts get their priority AI at spawn (Phase 23, plan
 * 23-24, AI-03, D-19).
 *
 * With the role-to-AI table (`PopulateOptions.ai`) the spawn gives a ship
 * added with a trader role the trader tree its primary role selects
 * (`newShipWithRole:`, `Universe.m:3638-3643`; `oolite-traderAI.js:43-59`), an
 * escort of a trader the `escort` tree (`setUpOneEscort:`,
 * `ShipEntity.m:1731-1746`), and a mother Oolite's `_maxEscortCount`, every
 * slot its `setUpMixedEscorts` loop processed (`ShipEntity.m:1644-1678`).
 * Without the table every ship is inert, as before plan 23-24. Each expected
 * value below is written from the Oolite source named beside it.
 */

import { describe, expect, it } from "vitest";

import { AI_REGISTRY } from "../../../../src/sim/ai/registry.js";
import {
  isStarted,
  maxEscorts,
} from "../../../../src/sim/ai/priority/state.js";
import type { AiComponent, AiContext } from "../../../../src/sim/ai/types.js";
import { ZERO_INTENT } from "../../../../src/sim/flight/controller.js";
import { initFlightState } from "../../../../src/sim/flight/state.js";
import { stepFlight } from "../../../../src/sim/flight/step.js";
import { DT } from "../../../../src/sim/step.js";
import type { Entity } from "../../../../src/sim/world/entity.js";
import { setUpEscorts } from "../../../../src/sim/world/population/escorts.js";
import type {
  GroupPlan,
  PopulationRecord,
  ShipDraft,
} from "../../../../src/sim/world/population/groups.js";
import {
  createPlannedShip,
  finishShips,
} from "../../../../src/sim/world/population/kit.js";
import {
  spawnPlannedGroups,
  type AutoAiTable,
} from "../../../../src/sim/world/population/spawn.js";
import type { PopulationDraws } from "../../../../src/sim/world/population/streams.js";
import { stepWorld } from "../../../../src/sim/world/step.js";
import { createWorld } from "../../../../src/sim/world/world.js";
import type { World } from "../../../../src/sim/world/world.js";
import { laveFixture } from "../../../helpers/lave.js";
import { committedPopulationRecords } from "../../../helpers/population-fixtures.js";

const lave = laveFixture();
const RECORDS = committedPopulationRecords();

/** The trade and escort rows of `autoAImap.plist` (pin 7437f22), plus a pirate and the police. */
const AUTO_AI: AutoAiTable = new Map([
  ["escort", "oolite-escortAI.js"],
  ["pirate", "oolite-pirateAI.js"],
  ["pirate-heavy-freighter", "oolite-pirateFreighterAI.js"],
  ["police", "oolite-policeAI.js"],
  ["sunskim-trader", "oolite-traderAI.js"],
  ["trader", "oolite-traderAI.js"],
  ["trader-courier", "oolite-traderAI.js"],
  ["trader-smuggler", "oolite-traderAI.js"],
]);

/** The short courier's registration ordinal: a builder whose spread is 0. */
const COURIER_ORDINAL = 7;

describe("priority AI at spawn (plan 23-24, AI-03)", () => {
  it.each([
    ["trader-courier", "trader-courier"],
    ["trader-smuggler", "trader-smuggler"],
    ["trader", "trader"],
    ["sunskim-trader", "trader"],
  ])("should give a ship added as %s the %s tree", (role, tree) => {
    // Arrange
    const ship = plannedShip(role, RECORDS);

    // Act
    const [spawned] = spawnGroup([ship], { ai: AUTO_AI });

    // Assert
    expect(treeOf(spawned)).toBe(tree);
  });

  it.each([["pirate"], ["police"]])(
    "should leave a ship added as %s inert",
    (role) => {
      // Arrange
      const ship = plannedShip(role, RECORDS);

      // Act
      const [spawned] = spawnGroup([ship], { ai: AUTO_AI });

      // Assert
      expect(spawned?.ai).toBeNull();
    },
  );

  it("should give a trader's escorts the escort tree", () => {
    // Arrange: a courier anaconda (no escort removal) with every slot desired.
    const { leader, escorts } = anacondaWithEscorts("trader-courier", 0);

    // Act
    const spawned = spawnGroup([leader, ...escorts], { ai: AUTO_AI });

    // Assert
    expect(treeOf(spawned[0])).toBe("trader-courier");
    expect(spawned.length).toBeGreaterThan(1);
    for (const escort of spawned.slice(1)) {
      expect(treeOf(escort)).toBe("escort");
    }
  });

  it("should leave the escorts of a pirate freighter inert with their mother", () => {
    // Arrange: anaconda-pirate's escort_roles are pirate fighters (shipdata).
    const records = RECORDS.filter(
      (record) =>
        record.key !== "boa-pirate" && record.key !== "boa-mk2-pirate",
    );
    const leader = plannedDraft("pirate-heavy-freighter", records);
    const escorts = setUpEscorts(
      leader,
      records,
      0,
      noDecrementDraws(),
      "pirate-heavy-freighter",
      0,
    );
    expect(escorts.length).toBeGreaterThan(0);

    // Act
    const spawned = spawnGroup(finishShips([leader, ...escorts]), {
      ai: AUTO_AI,
    });

    // Assert
    expect(spawned.map((ship) => ship.ai)).toEqual(spawned.map(() => null));
  });

  it("should give an anaconda mother its escorts plus the spare slots its loop processed", () => {
    // Arrange. anaconda escort_roles (shipdata.plist:280-284): escort -2..2,
    // escort-medium 0..4, escort-heavy -4..2, "" 0..2. At government 0 a draw
    // of 10 never passes `Ranrot() % 11 < government + 2`, so each entry keeps
    // its max: 2 + 4 + 2 slots with ships and 2 empty slots, and
    // `_maxEscortCount++` runs for all 10 (ShipEntity.m:1658-1677).
    const { leader, escorts } = anacondaWithEscorts("trader-courier", 0);
    expect(escorts).toHaveLength(8);

    // Act
    const [mother] = spawnGroup([leader, ...escorts], { ai: AUTO_AI });

    // Assert
    expect(capacityOf(mother)).toBe(10);
  });

  it("should give a trader whose escorts were removed a capacity of 0", () => {
    // Arrange: a role of exactly trader at government 7 always removes the
    // escorts before set-up (Universe.m:2657-2665), so no loop runs.
    const { leader, escorts } = anacondaWithEscorts("trader", 7);
    expect(escorts).toHaveLength(0);

    // Act
    const [mother] = spawnGroup([leader], { ai: AUTO_AI });

    // Assert
    expect(treeOf(mother)).toBe("trader");
    expect(capacityOf(mother)).toBe(0);
  });

  it("should spawn every ship inert without the table", () => {
    // Arrange
    const { leader, escorts } = anacondaWithEscorts("trader-courier", 0);

    // Act
    const spawned = spawnGroup([leader, ...escorts]);

    // Assert
    expect(spawned.map((ship) => ship.ai)).toEqual(spawned.map(() => null));
  });

  it("should run the trader's initialisation think on its spawn step and wake on its first-wake tick", () => {
    // Arrange: a player in flight, and a trader spawned on the next tick
    // (`aiStarted`, ShipEntity.m:2347-2351).
    const player = initFlightState(lave.layout);
    stepFlight(
      player,
      lave.layout,
      lave.config,
      ZERO_INTENT,
      [{ kind: "launch" }],
      DT,
    );
    stepFlight(
      player,
      lave.layout,
      lave.config,
      ZERO_INTENT,
      [{ kind: "skipLaunch" }],
      DT,
    );
    const spawnTick = player.tick + 1;
    const world = createWorld(0x5eed);
    const ship = plannedShip("trader", RECORDS);
    spawnPlannedGroups(world, lave.layout, [plan([ship])], RECORDS, {
      ai: AUTO_AI,
      tick: spawnTick,
    });
    const thinks: number[] = [];
    const registry = {
      ...AI_REGISTRY,
      priority: {
        ...AI_REGISTRY.priority,
        think: (ctx: AiContext): void => {
          thinks.push(ctx.view.tick);
          AI_REGISTRY.priority.think(ctx);
        },
      },
    };

    // Act: the spawn step, then up to five seconds.
    stepOnce(world, player, registry);
    const started = aiOf(world.store.live[0]);
    const startedNow = isStarted(started);
    const firstWake = started.wakeTick;
    while (player.tick < spawnTick + 600 && thinks.length < 2) {
      stepOnce(world, player, registry);
    }

    // Assert
    expect(thinks[0]).toBe(spawnTick);
    expect(startedNow).toBe(true);
    expect(firstWake).toBeGreaterThan(spawnTick);
    expect(thinks[1]).toBe(firstWake);
  });
});

// Helpers

/** Draws that never pass an escort roll at government 0 and take 0.5 elsewhere. */
function noDecrementDraws(): PopulationDraws {
  return {
    next: () => 0.5,
    // `% 11` of 10 is 10, never below `government + 2` = 2.
    nextU32: () => 10,
  };
}

function plannedDraft(
  role: string,
  records: readonly PopulationRecord[],
): ShipDraft {
  const draft = createPlannedShip(role, records, 7, noDecrementDraws());
  if (draft === undefined) throw new Error(`no record for ${role}`);
  return draft;
}

function plannedShip(role: string, records: readonly PopulationRecord[]) {
  const [ship] = finishShips([plannedDraft(role, records)]);
  if (ship === undefined) throw new Error("no ship");
  return ship;
}

/**
 * An anaconda added as `role` with the escorts `setUpEscorts` gives it at
 * `government`, as planned ships. The anaconda is the only trader record kept,
 * so the pick is certain.
 */
function anacondaWithEscorts(role: string, government: number) {
  const records = RECORDS.filter(
    (record) =>
      record.key === "anaconda" ||
      !record.roles.some((token) => token.startsWith("trader")),
  );
  const draft = plannedDraft(role, records);
  expect(draft.recordKey).toBe("anaconda");
  const drafts = setUpEscorts(
    draft,
    records,
    government,
    government === 0 ? noDecrementDraws() : alwaysDraws(0.3),
    role,
    7,
  );
  const [leader, ...escorts] = finishShips([draft, ...drafts]);
  if (leader === undefined) throw new Error("no leader");
  return { leader, escorts };
}

function alwaysDraws(value: number): PopulationDraws {
  return {
    next: () => value,
    nextU32: () => Math.floor(value * 4_294_967_296),
  };
}

function plan(ships: GroupPlan["ships"]): GroupPlan {
  return {
    ordinal: COURIER_ORDINAL,
    groupIndex: 0,
    location: "LANE_WP",
    remotePack: false,
    ships,
  };
}

/** Spawn one group into a fresh world and return its ships in id order. */
function spawnGroup(
  ships: GroupPlan["ships"],
  options: { readonly ai?: AutoAiTable } = {},
): readonly Entity[] {
  const world = createWorld(0x5eed);
  const result = spawnPlannedGroups(
    world,
    lave.layout,
    [plan(ships)],
    RECORDS,
    options,
  );
  expect(result.spawnedGroups).toBe(1);
  return world.store.live;
}

function aiOf(entity: Entity | undefined): AiComponent {
  const ai = entity?.ai;
  if (ai === undefined || ai === null) throw new Error("no AI");
  return ai;
}

function treeOf(entity: Entity | undefined): unknown {
  return aiOf(entity).params.tree;
}

function capacityOf(entity: Entity | undefined): number {
  return maxEscorts(aiOf(entity));
}

function stepOnce(
  world: World,
  player: ReturnType<typeof initFlightState>,
  registry: typeof AI_REGISTRY,
): void {
  stepFlight(player, lave.layout, lave.config, ZERO_INTENT, [], DT);
  stepWorld(world, player, lave.layout, DT, registry);
}
