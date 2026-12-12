// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Tripwires for two station-launch gaps no shipped content reaches today
 * (todo `.planning/todos/pending/2026-12-12-repopulation-robustness-followups.md`,
 * FIDELITY E-395).
 *
 * 1. Oolite refuses to launch a ship too large for the dock: `fitsInDock:`
 *    (`StationEntity.m:1246-1249`) asks the dock's `allowsLaunchingOf:`
 *    (`DockEntity.m:868-898`), which refuses a ship whose total bounding box
 *    fits the port's x and y dimensions in neither orientation.
 *    `launchFromStation` (`src/sim/world/departure.ts`) has no such test. The
 *    first test fails the day a hull the station can launch stops fitting a
 *    station port, so the rule is ported before that hull ships.
 * 2. `launchFromStation` refuses a ship whose AI is not a priority tree
 *    (`notPriority`), and the queue then drops it with its escorts
 *    (`src/sim/world/station-launch.ts`); Oolite would launch it with its own
 *    AI. The second test fails the day a record the station can launch builds
 *    without a priority tree.
 *
 * What the station can launch: the ported repopulator gates whose place is
 * the station (traders, couriers, smugglers, light hunters, police patrols,
 * interceptors), planned by `planForGate` over many rolls, with every record
 * that carries a planned ship's role (any of them can be picked) and every
 * record that carries an escort role of such a record; and the station's own
 * police, defence and patrol launches, whose hull roles are
 * `STATION_PENDING_ROLES`. The hull boxes are the compiled NPC boxes, which
 * hold no solid subentity (D16-23), so they are Oolite's `totalBoundingBox`.
 */

import { describe, expect, it } from "vitest";

import { isPriorityBuilt } from "../../../src/sim/ai/priority/state.js";
import type { RepopulationFacts } from "../../../src/sim/npc/stats.js";
import { STATION_KINDS } from "../../../src/content/stations.js";
import type { SpawnInit } from "../../../src/sim/world/entity.js";
import { NO_ENTITY } from "../../../src/sim/world/ids.js";
import type {
  GroupPlan,
  PlannedPopShip,
  PopulationRecord,
} from "../../../src/sim/world/population/groups.js";
import { pickPopulationRecord } from "../../../src/sim/world/population/kit.js";
import { planForGate } from "../../../src/sim/world/population/repop-plans.js";
import {
  repopDraws,
  repopStream,
} from "../../../src/sim/world/population/repop-streams.js";
import { REPOPULATOR_GATES } from "../../../src/sim/world/population/repop-table.js";
import {
  buildStationLaunchShip,
  buildStationPatrolShip,
  buildTrafficLaunchShip,
} from "../../../src/sim/world/population/spawn.js";
import { STATION_PENDING_ROLES } from "../../../src/sim/world/world.js";
import { npcHullBoxes } from "../../helpers/docking-port.js";
import { factsForcing } from "../../helpers/repop-fire.js";
import { dockGeometryOf } from "../../helpers/stations.js";

/** The world seeds and rolls the station gates are planned in. */
const SEEDS = [0x1234abcd, 0x0badf00d];
const ROLLS = 128;

const FITS_MESSAGE =
  "a hull no longer fits: port `allowsLaunchingOf:` into launchFromStation and update FIDELITY E-395";
const TREE_MESSAGE =
  "a station-launched record has no priority tree: launchFromStation would drop it with its escorts; launch it with its own AI and update FIDELITY E-395";

const facts = factsForcing({});
const stationGates = REPOPULATOR_GATES.filter(
  (gate) => gate.place === "station" && gate.status.kind === "port",
);
const plans = sampledPlans();

describe("the hulls the main station can launch", () => {
  it("should include the traders, the light hunters and the police hulls", () => {
    // Arrange, Act
    const keys = launchableRecords().map(({ key }) => key);

    // Assert
    expect(keys).toEqual(
      expect.arrayContaining([
        "python",
        "cobra3-trader",
        "anaconda",
        "sidewinder",
        "viper",
        "viper-interceptor",
        "sidewinder-escort",
      ]),
    );
  });

  it("should each fit every station port in Oolite's `allowsLaunchingOf:` rule", () => {
    // Arrange
    const hulls = npcHullBoxes();
    const records = launchableRecords();
    const misfits: string[] = [];

    // Act
    for (const kind of STATION_KINDS) {
      const port = dockGeometryOf(kind).port;
      for (const { key } of records) {
        const hull = hulls.get(key);
        if (hull === undefined) {
          misfits.push(`${key} has no hull box`);
          continue;
        }
        const width = hull.boundingBox.max.x - hull.boundingBox.min.x;
        const height = hull.boundingBox.max.y - hull.boundingBox.min.y;
        if (!allowsLaunchingOf(port, { width, height })) {
          misfits.push(
            `${key} (${width.toFixed(1)} x ${height.toFixed(1)}) does not fit the ${kind} port (${port.width.toFixed(1)} x ${port.height.toFixed(1)})`,
          );
        }
      }
    }

    // Assert
    expect(records.length).toBeGreaterThan(0);
    expect(misfits, `${misfits.join("; ")}: ${FITS_MESSAGE}`).toEqual([]);
  });
});

describe("the AI of the ships the main station can launch", () => {
  it("should plan both lone ships and escorts at the station gates", () => {
    // Arrange, Act
    const ships = plans.flatMap((plan) => plan.ships);

    // Assert
    expect(ships.some(({ role }) => role === "trader")).toBe(true);
    expect(ships.some(({ role }) => role === "hunter")).toBe(true);
    expect(ships.some(({ role }) => role === "police")).toBe(true);
    expect(ships.some(({ role }) => role === "interceptor")).toBe(true);
    expect(ships.some(({ escortSlot }) => escortSlot !== null)).toBe(true);
  });

  it("should give every planned ship of every station gate a priority tree", () => {
    // Arrange
    const failures = new Set<string>();

    // Act
    for (const plan of plans) {
      plan.ships.forEach((ship, member) => {
        if (!trafficLaunchIsPriority(plan, member)) {
          failures.add(`${ship.recordKey} as ${ship.role}`);
        }
      });
    }

    // Assert
    expect(
      [...failures],
      `${[...failures].join("; ")}: ${TREE_MESSAGE}`,
    ).toEqual([]);
  });

  it("should give a priority tree to every record a planned role or an escort role can pick", () => {
    // Arrange
    const failures = new Set<string>();
    let checked = 0;

    // Act
    for (const plan of plans) {
      plan.ships.forEach((ship, member) => {
        if (ship.escortSlot !== null) return;
        for (const record of candidatesFor(ship.role)) {
          checked += 1;
          if (
            !trafficLaunchIsPriority(withRecord(plan, member, record), member)
          ) {
            failures.add(`${record.key} as ${ship.role}`);
          }
          for (const escort of escortsOf(plan, member, record)) {
            checked += 1;
            const at = escort.ships.length - 1;
            if (!trafficLaunchIsPriority(escort, at)) {
              const last = escort.ships[at] as PlannedPopShip;
              failures.add(
                `${last.recordKey} as ${last.role} escorting ${record.key}`,
              );
            }
          }
        }
      });
    }

    // Assert
    expect(checked).toBeGreaterThan(0);
    expect(
      [...failures],
      `${[...failures].join("; ")}: ${TREE_MESSAGE}`,
    ).toEqual([]);
  });

  it("should give the police, defence and patrol launches a priority tree on every hull of their roles", () => {
    // Arrange
    const draws = repopDraws(SEEDS[0] ?? 0, 0, 0);
    const failures: string[] = [];
    const hulls = STATION_PENDING_ROLES.flatMap((role) =>
      candidatesFor(role).map((record) => ({ role, record })),
    );

    // Act
    for (const { role, record } of hulls) {
      const launches = [
        buildStationLaunchShip(
          { kind: "police", role },
          [record],
          0,
          draws,
          0,
          NO_ENTITY,
        ),
        buildStationLaunchShip(
          { kind: "defence", role },
          [record],
          0,
          draws,
          0,
          NO_ENTITY,
        ),
        buildStationPatrolShip(role, [record], 0, draws, 0, NO_ENTITY),
      ];
      if (!launches.every((built) => isPriorityInit(built?.init))) {
        failures.push(`${record.key} as ${role}`);
      }
    }

    // Assert
    expect(hulls.length).toBeGreaterThan(0);
    expect(failures, `${failures.join("; ")}: ${TREE_MESSAGE}`).toEqual([]);
  });
});

// Helpers

/**
 * `allowsLaunchingOf:`'s size rule (`DockEntity.m:872-875`): a ship fits when
 * its box's x and y extents fit the port's in one orientation or the other.
 */
function allowsLaunchingOf(
  port: { readonly width: number; readonly height: number },
  ship: { readonly width: number; readonly height: number },
): boolean {
  const straight = ship.width <= port.width && ship.height <= port.height;
  const turned = ship.width <= port.height && ship.height <= port.width;
  return straight || turned;
}

/** Every plan of every ported station gate over the sampled seeds and rolls, with ships. */
function sampledPlans(): readonly GroupPlan[] {
  const found: GroupPlan[] = [];
  for (const seed of SEEDS) {
    for (let roll = 0; roll < ROLLS; roll += 1) {
      for (const gate of stationGates) {
        const plan = planForGate(facts, seed, roll, gate.ordinal);
        if (plan !== undefined && plan.ships.length > 0) found.push(plan);
      }
    }
  }
  return found;
}

/** The records `role` can pick: those with a positive weight for it. */
function candidatesFor(role: string): readonly PopulationRecord[] {
  return facts.records.filter(
    (record) => pickPopulationRecord(0, [record], role) !== undefined,
  );
}

/** The non-empty escort roles a record authors. */
function escortRolesOf(record: PopulationRecord): readonly string[] {
  return (record.escortRoles ?? [])
    .map(({ role }) => role)
    .filter((role) => role !== "");
}

/**
 * Every record the station path can build: those of the sampled plans, every
 * candidate of their roles and of those candidates' escort roles, and every
 * candidate of the station's own launch roles.
 */
function launchableRecords(): readonly PopulationRecord[] {
  const roles = new Set<string>(STATION_PENDING_ROLES);
  for (const plan of plans) for (const { role } of plan.ships) roles.add(role);
  for (const role of [...roles]) {
    for (const record of candidatesFor(role)) {
      for (const escortRole of escortRolesOf(record)) roles.add(escortRole);
    }
  }
  const keys = new Set(
    plans.flatMap(({ ships }) => ships.map((s) => s.recordKey)),
  );
  for (const role of roles) {
    for (const { key } of candidatesFor(role)) keys.add(key);
  }
  return facts.records.filter(({ key }) => keys.has(key));
}

/** `plan` with ship `member` on `record`. */
function withRecord(
  plan: GroupPlan,
  member: number,
  record: PopulationRecord,
): GroupPlan {
  return {
    ...plan,
    ships: plan.ships.map((ship, i) =>
      i === member ? { ...ship, recordKey: record.key } : ship,
    ),
  };
}

/**
 * For ship `member` of `plan` on `mother`, one plan per record each of the
 * mother's escort roles can pick: the plan with that escort appended, owned
 * by the mother, on the first escort the samples planned as a template.
 */
function escortsOf(
  plan: GroupPlan,
  member: number,
  mother: PopulationRecord,
): readonly GroupPlan[] {
  const template = plans
    .flatMap(({ ships }) => ships)
    .find(({ escortSlot }) => escortSlot !== null);
  if (template === undefined) return [];
  const base = withRecord(plan, member, mother);
  return escortRolesOf(mother).flatMap((role) =>
    candidatesFor(role).map((escort) => ({
      ...base,
      ships: [
        ...base.ships,
        {
          ...template,
          recordKey: escort.key,
          role,
          ownerIndex: member,
          leaderIndex: member,
          escortSlot: 0,
        },
      ],
    })),
  );
}

/** Whether ship `member` of `plan`, built as the station's traffic launch builds it, has a priority AI. */
function trafficLaunchIsPriority(plan: GroupPlan, member: number): boolean {
  const built = buildTrafficLaunchShip(
    plan,
    member,
    facts satisfies Pick<RepopulationFacts, "records" | "autoAi">,
    repopStream(SEEDS[0] ?? 0, 0, 0, "cargo"),
    0,
    { ownerId: NO_ENTITY, groupId: NO_ENTITY },
  );
  return isPriorityInit(built?.init);
}

/** What `launchFromStation` asks of an init before it launches it: a ship with a priority AI. */
function isPriorityInit(init: SpawnInit | undefined): boolean {
  if (init === undefined || init.kind !== "ship") return false;
  const ai = init.ai;
  return ai !== undefined && ai !== null && isPriorityBuilt(ai);
}
