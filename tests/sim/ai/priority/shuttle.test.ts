// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The shuttle AI of an escape capsule (AI-17, Phase 32 plan 32-06): Oolite's
 * `oolite-shuttleAI.js`, which `launchPodWithCrew:` gives a launched capsule
 * (`ShipEntity.m:2066`).
 *
 * The journeys run through `stepSim` on the Node twin of a Lave session with
 * the AI on (`tests/helpers/ai-world.ts`), its traffic removed so that the
 * capsule is the only ship. The expected outcomes are Oolite's rules, not a
 * run of this port:
 *
 * - the script sets `sendsDistressCalls` and `allowPlanetaryLanding`, the
 *   friendly roles `oolite-pirate-victim` (`oolite-shuttleAI.js:34-35`, `:46`)
 *   and the comms role `escapepod` for a ship whose primary role is the
 *   capsule's, `shuttle` for any other (`:37-44`);
 * - with nothing selected the last entry of its list picks a destination
 *   (`configurationSelectShuttleDestination`, `oolite-priorityai.js:4269-4317`):
 *   the planet or a friendly station, one draw among those within five
 *   main-planet radii;
 * - with a station selected it approaches, then docks once the station is on
 *   its scanner (`oolite-shuttleAI.js:59-74`), and a docking ship leaves
 *   through the station without dying (`enterDock:`, WORLD-09).
 *
 * The capsule starts on the dock's side of the station. The oracle replays of
 * the tree are `shuttle.replay.test.ts`.
 */

import { describe, expect, it } from "vitest";

import {
  createPriorityAi,
  createShuttleAi,
} from "../../../../src/sim/ai/priority.js";
import { TREE_CONSTANTS } from "../../../../src/sim/ai/priority/flags.js";
import {
  commsRole,
  isStarted,
  playerRoleKnown,
  readSlot,
} from "../../../../src/sim/ai/priority/state.js";
import { SHUTTLE_TREE_ID } from "../../../../src/sim/ai/priority/trees.js";
import { TICKS_PER_SECOND } from "../../../../src/sim/ai/time.js";
import type { AiComponent } from "../../../../src/sim/ai/types.js";
import {
  add,
  identity,
  normalizeVec,
  scale,
  sub,
  vec,
} from "../../../../src/sim/math.js";
import type { Vec3 } from "../../../../src/sim/math.js";
import { spawnCapsule } from "../../../../src/sim/world/capsule.js";
import type { Entity } from "../../../../src/sim/world/entity.js";
import { MAIN_STATION_ID, NO_ENTITY } from "../../../../src/sim/world/ids.js";
import { isScanClass } from "../../../../src/sim/world/populate.js";
import { killEntity, spawnEntity } from "../../../../src/sim/world/world.js";
import type { World } from "../../../../src/sim/world/world.js";
import {
  aiWorldTwin,
  debrisCount,
  distanceBetween,
  parkPlayer,
  runTwin,
} from "../../../helpers/ai-world.js";
import type { AiWorldTwin } from "../../../helpers/ai-world.js";

/**
 * The world epoch whose AI stream makes the capsule's destination draw take
 * the station. 30 km from Lave's station both the planet and the station are
 * within five planet radii, so both are on the near list and the draw decides
 * (`oolite-priorityai.js:4305`); a test that needs the station asserts the
 * selection, so a moved stream fails there and names this constant.
 */
const STATION_EPOCH = 1;

/** How far from the main station the capsule starts, in metres. */
const START_DISTANCE = 30_000;

/** The first think, the first wake after it and the selection: well under 5 s. */
const SELECT_BOUND_TICKS = 5 * TICKS_PER_SECOND;

/**
 * Twenty simulated minutes: the bound of the dock journey. 30 km at the
 * capsule's 50 m/s is ten minutes, and the corridor's stages add two.
 */
const JOURNEY_BOUND_TICKS = 20 * 60 * TICKS_PER_SECOND;

/** A journey runs some ninety thousand world steps. */
const SCENARIO_TIMEOUT_MS = 120_000;

/** The hull of the ship that is no capsule: Oolite's own shuttle. */
const OTHER_HULL_KEY = "shuttle";

/** Remove every ship of a freshly populated world, so the capsule flies alone. */
function removeTraffic(world: World): void {
  for (const entity of [...world.store.live]) {
    if (entity.kind === "ship") killEntity(world, entity.id);
  }
}

/** A Lave twin with no traffic and the player parked beside the station. */
function emptyTwin(epoch: number): AiWorldTwin {
  const twin = aiWorldTwin({ epoch, arrange: removeTraffic });
  parkPlayer(twin);
  return twin;
}

/** The point `metres` from the main station on its dock's side, toward the planet. */
function dockSidePoint(twin: AiWorldTwin, metres: number): Vec3 {
  const { planet, station } = twin.layout;
  const toPlanet = normalizeVec(sub(planet.position, station.position));
  return add(station.position, scale(toPlanet, metres));
}

/** The AI component of a ship that has one. */
function aiOf(ship: Entity): AiComponent {
  if (ship.ai === null) throw new Error("the ship has no AI");
  return ship.ai;
}

/** Spawn an escape capsule at rest at `position` with the shuttle AI, due now. */
function spawnShuttleCapsule(twin: AiWorldTwin, position: Vec3): Entity {
  const model = twin.content.debris?.capsule;
  if (model === undefined) throw new Error("the content has no capsule model");
  const id = spawnCapsule(twin.world, model, {
    position,
    orientation: identity(),
    velocity: vec(0, 0, 0),
    tick: twin.state.tick,
    crew: {
      seed: [1, 2, 3, 4, 5, 6],
      originSystem: twin.system.systemIndex,
      legalStatus: 0,
      insuranceCredits: 0,
    },
    ownerId: NO_ENTITY,
    temperature: 60,
    ai: createShuttleAi(twin.state.tick),
  });
  const capsule = twin.world.store.get(id);
  if (capsule === undefined) throw new Error("the capsule was refused");
  return capsule;
}

/** Spawn a ship that is no capsule at rest at `position` with the shuttle AI, due now. */
function spawnShuttleShip(twin: AiWorldTwin, position: Vec3): Entity {
  const record = twin.content.records.find(
    (entry) => entry.key === OTHER_HULL_KEY,
  );
  if (record === undefined || !isScanClass(record.scanClass)) {
    throw new Error(`no ${OTHER_HULL_KEY} record with a known scan class`);
  }
  const result = spawnEntity(
    twin.world,
    {
      kind: "ship",
      specKey: record.key,
      role: "shuttle",
      scanClass: record.scanClass,
      position,
      orientation: identity(),
      radius: record.radius,
      speed: 0,
      ai: createShuttleAi(twin.state.tick),
      maxEnergy: record.maxEnergy,
      energyRechargeRate: record.energyRechargeRate,
    },
    twin.state.tick,
  );
  if (!result.ok) throw new Error(`the ship was refused: ${result.reason}`);
  return result.entity;
}

/** Whether the ship's AI has selected a station or a planet. */
function hasSelected(ship: Entity): boolean {
  const { params } = aiOf(ship);
  return readSlot(params, "stn") !== null || readSlot(params, "pln") !== null;
}

describe("createShuttleAi", () => {
  it("should build a priority record for the shuttle tree whose first think is due at the given tick", () => {
    // Act
    const ai = createShuttleAi(77);

    // Assert
    expect(ai.aiKey).toBe("priority");
    expect(readSlot(ai.params, "tree")).toBe("shuttle");
    expect(ai.nextThinkTick).toBe(77);
    expect(isStarted(ai)).toBe(false);
    expect(ai).toEqual(createPriorityAi(SHUTTLE_TREE_ID, 77));
  });
});

describe("the shuttle tree's constants", () => {
  it("should set the two flags and the friendly roles of the script, and no escort or leader facts", () => {
    // `oolite-shuttleAI.js:34-35` and `:46`.
    expect(TREE_CONSTANTS.shuttle).toEqual({
      flags: ["sendsDistressCalls", "allowPlanetaryLanding"],
      friendlyRoles: ["oolite-pirate-victim"],
      personalityMatchesLeader: null,
      escortRole: null,
      leaderRole: null,
    });
  });
});

describe("the shuttle AI's start", () => {
  it("should give an escape capsule the comms role escapepod and leave the player's role unknown", () => {
    // Arrange
    const twin = emptyTwin(STATION_EPOCH);
    const capsule = spawnShuttleCapsule(
      twin,
      dockSidePoint(twin, START_DISTANCE),
    );

    // Act
    runTwin(twin, SELECT_BOUND_TICKS, () => isStarted(aiOf(capsule)));

    // Assert
    expect(isStarted(aiOf(capsule))).toBe(true);
    expect(commsRole(aiOf(capsule))).toBe("escapepod");
    expect(playerRoleKnown(aiOf(capsule))).toBe(false);
  });

  it("should give a ship that is no capsule the comms role shuttle", () => {
    // Arrange
    const twin = emptyTwin(STATION_EPOCH);
    const ship = spawnShuttleShip(twin, dockSidePoint(twin, START_DISTANCE));

    // Act
    runTwin(twin, SELECT_BOUND_TICKS, () => isStarted(aiOf(ship)));

    // Assert
    expect(isStarted(aiOf(ship))).toBe(true);
    expect(commsRole(aiOf(ship))).toBe("shuttle");
    expect(playerRoleKnown(aiOf(ship))).toBe(false);
  });
});

describe("a capsule with the shuttle AI near the main station", () => {
  it(
    "should select the station, approach it and dock, leaving without a kill, a hit or debris",
    () => {
      // Arrange
      const twin = emptyTwin(STATION_EPOCH);
      const station = twin.layout.station;
      const debrisBefore = debrisCount(twin.world);
      const killsBefore = twin.combat.standing.kills;
      const capsule = spawnShuttleCapsule(
        twin,
        dockSidePoint(twin, START_DISTANCE),
      );

      // Act: the first wake selects, then the journey.
      runTwin(twin, SELECT_BOUND_TICKS, () => hasSelected(capsule));
      const selectedStation = readSlot(aiOf(capsule).params, "stn");
      const selectedPlanet = readSlot(aiOf(capsule).params, "pln");
      const halfway = runTwin(
        twin,
        JOURNEY_BOUND_TICKS,
        () =>
          distanceBetween(capsule.position, station.position) <
          START_DISTANCE / 2,
      );
      const journey = runTwin(twin, JOURNEY_BOUND_TICKS, (run) =>
        run.removedAt.has(capsule.id),
      );

      // Assert: the station is selected, the planet is not (STATION_EPOCH).
      expect(selectedStation).toBe(MAIN_STATION_ID);
      expect(selectedPlanet).toBeNull();
      // It approached under its own power and was still flying halfway.
      expect(halfway.removedAt.has(capsule.id)).toBe(false);
      expect(halfway.ticks).toBeLessThan(JOURNEY_BOUND_TICKS);
      // It left inside the station's sphere, where only the dock takes a ship.
      expect(journey.removedAt.has(capsule.id)).toBe(true);
      const last = journey.lastPosition.get(capsule.id) ?? capsule.position;
      expect(distanceBetween(last, station.position)).toBeLessThan(
        station.radius,
      );
      // WORLD-09: docked, not destroyed.
      for (const log of [halfway, journey]) {
        expect(
          log.events.filter(
            (event) =>
              event.kind === "shipDestroyed" || event.kind === "shipHit",
          ),
        ).toEqual([]);
        expect(log.maxDebris).toBe(debrisBefore);
      }
      expect(twin.combat.standing.kills).toBe(killsBefore);
    },
    SCENARIO_TIMEOUT_MS,
  );
});
