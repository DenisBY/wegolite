// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Traders, pirates and their escorts get their priority AI at spawn (Phase 23,
 * plan 23-24, AI-03, D-19; the pirates since plan 23.1-17, AI-04).
 *
 * With the role-to-AI table (`PopulateOptions.ai`) the spawn gives a ship
 * added with a trader role the trader tree its primary role selects
 * (`newShipWithRole:`, `Universe.m:3638-3643`; `oolite-traderAI.js:43-59`), an
 * escort of a trader the `escort` tree (`setUpOneEscort:`,
 * `ShipEntity.m:1731-1746`), and a mother Oolite's `_maxEscortCount`, every
 * slot its `setUpMixedEscorts` loop processed (`ShipEntity.m:1644-1678`).
 * A pirate takes the tree of the AI Oolite gives it: by role from the table
 * (`oolite-pirateAI.js`), or by the populator's `switchAI` for a pack's
 * interceptors, fighters and leader (`oolite-populator.js:1758`, `:1777`,
 * `:1870`), the freighter's and interceptor's on the start branch `aiStarted`
 * takes (`oolite-pirateFreighterAI.js:113-157`,
 * `oolite-pirateInterceptorAI.js:112-168`); the escorts of a pirate freighter
 * fly the escort tree. Since plan 25-15 a police ship and a light hunter fly
 * their law trees (`tests/sim/world/population/law-spawn.test.ts` covers each
 * builder); a medium or heavy hunter stays inert (D9). Without the table every
 * ship is inert, as before plan 23-24. Each expected value below is written
 * from the Oolite source named beside it.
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
import { planSystemGroups } from "../../../../src/sim/world/population/groups.js";
import type {
  GroupPlan,
  PopulationRecord,
  ShipDraft,
} from "../../../../src/sim/world/population/groups.js";
import {
  createPlannedShip,
  finishShips,
} from "../../../../src/sim/world/population/kit.js";
import { buildPiratePack } from "../../../../src/sim/world/population/pirates.js";
import type { PackSize } from "../../../../src/sim/world/population/pirates.js";
import type { SystemFacts } from "../../../../src/sim/world/population/plan.js";
import {
  priorityTreeOf,
  spawnPlannedGroups,
  type AutoAiTable,
} from "../../../../src/sim/world/population/spawn.js";
import type { PopulationDraws } from "../../../../src/sim/world/population/streams.js";
import { stepWorld } from "../../../../src/sim/world/step.js";
import { createWorld } from "../../../../src/sim/world/world.js";
import type { World } from "../../../../src/sim/world/world.js";
import { committedAiTrafficContent } from "../../../helpers/ai-world.js";
import { laveFixture } from "../../../helpers/lave.js";
import {
  committedPopulationRecords,
  countDrawsFromFixture,
  factsFromFixture,
  loadPopulationFixture,
  loadPopulationFixtures,
  recordedDraws,
} from "../../../helpers/population-fixtures.js";
import type {
  PopulationFixture,
  PopulationGroup,
} from "../../../oracles/population/schema.js";

const lave = laveFixture();
const RECORDS = committedPopulationRecords();

/** The committed `autoAImap.plist` table (pin 7437f22), as the app builds it. */
const AUTO_AI: AutoAiTable = committedAutoAiTable();

/** A heavy pack's base counts give fighters of all three classes and two interceptors (`:1927-1953`). */
const PACK: PackSize = "heavy";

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

  it.each([
    ["police", "police"],
    ["hunter", "hunter"],
  ])(
    "should give a ship added as %s the %s tree (plan 25-15, autoAImap.plist)",
    (role, tree) => {
      // Arrange
      const ship = plannedShip(role, RECORDS);

      // Act
      const [spawned] = spawnGroup([ship], { ai: AUTO_AI });

      // Assert
      expect(spawned?.ai?.params.tree ?? null).toBe(tree);
    },
  );

  it("should leave a ship added as hunter-medium inert (D9: no leader AI)", () => {
    // Arrange
    const ship = plannedShip("hunter-medium", RECORDS);

    // Act
    const [spawned] = spawnGroup([ship], { ai: AUTO_AI });

    // Assert
    expect(spawned?.ai).toBeNull();
  });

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

  it("should give the escorts of a pirate freighter the escort tree, now their mother flies one", () => {
    // Arrange: anaconda-pirate's escort_roles are pirate fighters (shipdata).
    // `setUpOneEscort:` gives an escort `table["escort"]` whatever its mother
    // (ShipEntity.m:1731-1746).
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

    // Assert: the table gives the leader the freighter AI; at home, bound for
    // home, it takes the `local` branch.
    expect(treeOf(spawned[0])).toBe("pirate-freighter-local");
    for (const escort of spawned.slice(1)) {
      expect(treeOf(escort)).toBe("escort");
    }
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

describe("pirate trees at spawn (plan 23.1-17, AI-04)", () => {
  it("should give a ship added as pirate the pirate tree (oolite-pirateAI.js by role)", () => {
    // Arrange: `_addIndependentPirate` adds `pirate` and switches no AI.
    const ship = plannedShip("pirate", RECORDS);

    // Act
    const [spawned] = spawnGroup([ship], { ai: AUTO_AI });

    // Assert
    expect(treeOf(spawned)).toBe("pirate");
  });

  it("should fly a local pack's leader, fighters, interceptors and escorts on the trees Oolite gives them", () => {
    // Arrange: a heavy local pack; home and destination are this system.
    const ships = buildPiratePack(
      laveFacts(),
      RECORDS,
      packDraws(),
      PACK,
      "local",
    );

    // Act
    const spawned = spawnGroup(ships, { ai: AUTO_AI });

    // Assert
    const byRole = treesByPlannedRole(ships, spawned);
    expect(byRole.get("pirate-heavy-freighter")).toEqual([
      "pirate-freighter-local",
    ]);
    for (const fighter of [
      "pirate-light-fighter",
      "pirate-medium-fighter",
      "pirate-heavy-fighter",
    ]) {
      expect(byRole.get(fighter)?.length ?? 0, fighter).toBeGreaterThan(0);
      expect(new Set(byRole.get(fighter)), fighter).toEqual(
        new Set(["pirate-fighter"]),
      );
    }
    expect(byRole.get("pirate-interceptor")?.length ?? 0).toBeGreaterThan(0);
    expect(new Set(byRole.get("pirate-interceptor"))).toEqual(
      new Set(["pirate-interceptor-local"]),
    );
    expect(byRole.get("escort")?.length ?? 0).toBeGreaterThan(0);
    expect(new Set(byRole.get("escort"))).toEqual(new Set(["escort"]));
  });

  it("should switch a fighter that fell back to the generic pirate role to the fighter tree", () => {
    // Arrange: no record carries the fighter roles, so `_addPirateAssistant`
    // adds `pirate` and still switches its AI (`:1772-1778`).
    const records = RECORDS.filter(
      (record) =>
        !record.roles.some((token) =>
          /^pirate-(light|medium|heavy)-fighter\b/.test(token),
        ),
    );
    const ships = buildPiratePack(
      laveFacts(),
      records,
      packDraws(),
      PACK,
      "local",
    );
    const fallen = ships
      .map((ship, at) => ({ ship, at }))
      .filter(({ ship }) => ship.role === "pirate" && ship.groupRecord);
    expect(fallen.length).toBeGreaterThan(0);

    // Act
    const spawned = spawnGroup(ships, { ai: AUTO_AI }, records);

    // Assert
    for (const { at } of fallen) {
      expect(treeOf(spawned[at])).toBe("pirate-fighter");
    }
  });

  it("should not switch the AI of a pack ship whose record forbids the auto AI", () => {
    // Arrange: `if (asst[0].autoAI)` and `if (lead[0].autoAI)` guard each
    // switch; without `auto_ai` the ship keeps its own AI, which has no tree.
    const records = RECORDS.map((record) => ({ ...record, autoAi: 0 }));
    const ships = buildPiratePack(
      laveFacts(),
      records,
      packDraws(),
      PACK,
      "local",
    );

    // Act
    const spawned = spawnGroup(ships, { ai: AUTO_AI }, records);

    // Assert
    expect(ships.every((ship) => ship.switchedAi === undefined)).toBe(true);
    expect(spawned.map((ship) => ship.ai)).toEqual(spawned.map(() => null));
  });

  it.each([
    // [home, destination, fuel tenths, freighter tree, interceptor tree]
    [7, 7, 70, "pirate-freighter-local", "pirate-interceptor-local"],
    [7, 55, 70, "pirate-freighter-outbound", "pirate-interceptor-outbound"],
    [7, 55, 69, "pirate-freighter-home", "pirate-interceptor-home"],
    [55, 7, 70, "pirate-freighter-away", "pirate-interceptor-away"],
  ] as const)(
    "should take the start branch of home %i, destination %i and fuel %i in system 7",
    (homeSystem, destinationSystem, fuel, freighter, interceptor) => {
      // Arrange: `aiStarted` tests home == destination, then home == system.ID
      // with `fuel == 7` (oolite-pirateFreighterAI.js:113-157,
      // oolite-pirateInterceptorAI.js:112-168).
      const pack = buildPiratePack(
        laveFacts(),
        RECORDS,
        packDraws(),
        PACK,
        "local",
      );
      const ships = pack.map((ship) => ({
        ...ship,
        homeSystem,
        destinationSystem,
        fuel,
      }));

      // Act
      const spawned = spawnGroup(ships, { ai: AUTO_AI });

      // Assert
      const byRole = treesByPlannedRole(ships, spawned);
      expect(byRole.get("pirate-heavy-freighter")).toEqual([freighter]);
      expect(new Set(byRole.get("pirate-interceptor"))).toEqual(
        new Set([interceptor]),
      );
    },
  );

  it("should give a pirate-aegis-raider its own interceptor tree (oolite-pirateInterceptorAI.js:42)", () => {
    // Arrange: `pirate-aegis-raider` maps to the interceptor AI by role.
    const ship = plannedShip("pirate-aegis-raider", RECORDS);

    // Act
    const [spawned] = spawnGroup([ship], { ai: AUTO_AI });

    // Assert: at home with home == destination, the `local` branch.
    expect(treeOf(spawned)).toBe("pirate-aegis-raider-local");
  });

  it("should give every recorded ship Oolite switched the tree of its new AI, and the opportunist the trader's", () => {
    // Arrange: every committed populator fixture, planned whole from its
    // recorded draws; the recorded `switchAI` writes name the AI Oolite gave.
    const seen = new Map<string, number>();
    for (const loaded of loadPopulationFixtures()) {
      const plans = replayedPlans(loaded.fixture);
      for (const [g, group] of loaded.fixture.groups.entries()) {
        const planned = plans[g];
        if (planned === undefined) throw new Error(`${loaded.id}: no plan`);
        const records = planned.ships.map((ship) => recordOf(ship.recordKey));
        for (const [at, recorded] of group.ships.entries()) {
          const file = recorded.writes
            .filter((write) => write.member === "switchAI")
            .at(-1)?.value;
          if (typeof file !== "string") continue;
          const ship = planned.ships[at];
          if (ship === undefined) throw new Error("no planned ship");

          // Act
          const tree = priorityTreeOf(
            planned.ships,
            records,
            at,
            AUTO_AI,
            planned.system,
          );

          // Assert: the initial populator's packs are bound for this system,
          // from it (local) or from another (away); the opportunist's switch
          // is a cut (E-204), so it flies the trader tree.
          const branch =
            ship.homeSystem === ship.destinationSystem ? "local" : "away";
          const expected = SWITCHED_TREE[file]?.(branch);
          expect(tree, `${loaded.id} ${String(g)}/${String(at)} ${file}`).toBe(
            expected,
          );
          seen.set(file, (seen.get(file) ?? 0) + 1);
        }
      }
    }
    // Not vacuous: the sample holds every switch the populator makes.
    expect([...seen.keys()].sort()).toEqual(Object.keys(SWITCHED_TREE).sort());
  });
});

// Helpers

/** The tree each recorded `switchAI` file gives, by start branch. */
const SWITCHED_TREE: Readonly<
  Record<string, (branch: "local" | "away") => string>
> = {
  "oolite-traderOpportunistAI.js": () => "trader",
  "oolite-pirateFighterAI.js": () => "pirate-fighter",
  "oolite-pirateFreighterAI.js": (branch) => `pirate-freighter-${branch}`,
  "oolite-pirateInterceptorAI.js": (branch) => `pirate-interceptor-${branch}`,
};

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

/** The system every hand-built plan here is planned in (Lave, as `plannedDraft` plans). */
const PLAN_SYSTEM = 7;

function plan(ships: GroupPlan["ships"]): GroupPlan {
  return {
    ordinal: COURIER_ORDINAL,
    groupIndex: 0,
    location: "LANE_WP",
    remotePack: false,
    system: PLAN_SYSTEM,
    ships,
  };
}

/** Spawn one group into a fresh world and return its ships in id order. */
function spawnGroup(
  ships: GroupPlan["ships"],
  options: { readonly ai?: AutoAiTable } = {},
  records: readonly PopulationRecord[] = RECORDS,
): readonly Entity[] {
  const world = createWorld(0x5eed);
  const result = spawnPlannedGroups(
    world,
    lave.layout,
    [plan(ships)],
    records,
    options,
  );
  expect(result.spawnedGroups).toBe(1);
  return world.store.live;
}

/** The committed role-to-AI table, as `trafficContent` builds it. */
function committedAutoAiTable(): AutoAiTable {
  const table = committedAiTrafficContent().ai?.autoAiMap;
  if (table === undefined) throw new Error("no committed AI table");
  return table;
}

/** Lave's recorded populator facts. */
function laveFacts(): SystemFacts {
  return factsFromFixture(loadPopulationFixture("g0-s7-seed1"));
}

/**
 * Draws for `buildPiratePack`: 0.5 everywhere, so each class count is its
 * base count (`floor(k + 0.5 + 0.5 - 0.5)`), and no escort roll passes.
 */
function packDraws(): PopulationDraws {
  return noDecrementDraws();
}

/**
 * The trees of the spawned ships by the role each was added with, the
 * engine's escorts (which are added with an `escort_roles` role) as `escort`.
 */
function treesByPlannedRole(
  ships: GroupPlan["ships"],
  spawned: readonly Entity[],
): Map<string, unknown[]> {
  expect(spawned).toHaveLength(ships.length);
  const byRole = new Map<string, unknown[]>();
  for (const [at, ship] of ships.entries()) {
    const role = ship.escortSlot === null ? ship.role : "escort";
    const list = byRole.get(role) ?? [];
    list.push(treeOf(spawned[at]));
    byRole.set(role, list);
  }
  return byRole;
}

/** The committed record of `key`. */
function recordOf(key: string): PopulationRecord {
  const record = RECORDS.find((candidate) => candidate.key === key);
  if (record === undefined) throw new Error(`no record ${key}`);
  return record;
}

/** A recorded system planned whole from its recorded draws, in engine order. */
function replayedPlans(fixture: PopulationFixture): readonly GroupPlan[] {
  const byKey = new Map<string, PopulationGroup>();
  for (const group of fixture.groups) {
    byKey.set(`${String(group.entry)}/${String(group.index)}`, group);
  }
  return planSystemGroups(factsFromFixture(fixture), RECORDS, {
    counts: countDrawsFromFixture(fixture),
    group: (ordinal, groupIndex) => {
      const group = byKey.get(`${String(ordinal)}/${String(groupIndex)}`);
      if (group === undefined) throw new Error("no recorded group");
      return recordedDraws(group);
    },
  });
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
