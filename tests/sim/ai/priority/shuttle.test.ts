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
 *   through the station without dying (`enterDock:`, WORLD-09);
 * - with the planet selected it approaches and, near the surface, lands
 *   (`:76-90`, `behaviourLandOnPlanet`, `oolite-priorityai.js:3604-3609`); a
 *   landing ship wholly inside the planet leaves without dying
 *   (`landOnPlanet:`, `ShipEntity.m:12219-12233`; `retireShip(id, "landed")`);
 * - nearing the surface alone lands nothing: the engine's
 *   `shipApproachingPlanetSurface` (`ShipEntity.m:6685`) never reaches the
 *   handler the library registers as `approachingPlanetSurface` (`:4890`), so
 *   a capsule bound for the station keeps flying there.
 *
 * The capsule starts on the dock's side of the station. The oracle replays of
 * the tree are `shuttle.replay.test.ts`.
 *
 * The populator's shuttles do not fly this tree yet: its gate is cut and
 * `oolite-shuttleAI.js` maps to no tree at spawn (todo
 * `.planning/todos/pending/2026-12-19-population-shuttles-shuttle-tree.md`).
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
import {
  MAIN_STATION_ID,
  NO_ENTITY,
  PLANET_ID,
} from "../../../../src/sim/world/ids.js";
import { isScanClass } from "../../../../src/sim/world/populate.js";
import {
  createPlannedShip,
  finishShips,
} from "../../../../src/sim/world/population/kit.js";
import { priorityTreeOf } from "../../../../src/sim/world/population/spawn.js";
import { killEntity, spawnEntity } from "../../../../src/sim/world/world.js";
import type { World } from "../../../../src/sim/world/world.js";
import {
  aiWorldTwin,
  committedAiTrafficContent,
  debrisCount,
  distanceBetween,
  parkPlayer,
  runTwin,
} from "../../../helpers/ai-world.js";
import type { AiWorldTwin } from "../../../helpers/ai-world.js";
import { committedPopulationRecords } from "../../../helpers/population-fixtures.js";

/**
 * The world epoch whose AI stream makes the capsule's destination draw take
 * the station. 30 km from Lave's station both the planet and the station are
 * within five planet radii, so both are on the near list and the draw decides
 * (`oolite-priorityai.js:4305`); a test that needs the station asserts the
 * selection, so a moved stream fails there and names this constant.
 */
const STATION_EPOCH = 1;

/**
 * The world epoch whose AI stream makes the same draw, from the same start,
 * take the planet. The landing test asserts the selection too.
 */
const PLANET_EPOCH = 2;

/** How far from the main station the capsule starts, in metres. */
const START_DISTANCE = 30_000;

/** The first think, the first wake after it and the selection: well under 5 s. */
const SELECT_BOUND_TICKS = 5 * TICKS_PER_SECOND;

/**
 * Twenty simulated minutes: the bound of the dock journey. 30 km at the
 * capsule's 50 m/s is ten minutes, and the corridor's stages add two.
 */
const JOURNEY_BOUND_TICKS = 20 * 60 * TICKS_PER_SECOND;

/**
 * The zone `checkForAegis` calls near the surface: closer than 500 m
 * (`(d2 - r2) < 250000 + 1000 x r` is `d < r + 500`, `ShipEntity.m:6681`).
 */
const NEAR_SURFACE_HEIGHT = 500;

/** A start just above that zone, in metres above the surface. */
const ABOVE_ZONE = 505;

/** The capsule's drift toward the planet at that start, in m/s: its top speed. */
const DRIFT_SPEED = 50;

/** A minute near the surface: a hundred of the capsule's 0.6 s wakes. */
const NEAR_SURFACE_TICKS = 60 * TICKS_PER_SECOND;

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

/** The point `height` metres above the planet's surface on the station's side. */
function abovePlanet(twin: AiWorldTwin, height: number): Vec3 {
  const { planet, station } = twin.layout;
  const toStation = normalizeVec(sub(station.position, planet.position));
  return add(planet.position, scale(toStation, planet.radius + height));
}

/** The AI component of a ship that has one. */
function aiOf(ship: Entity): AiComponent {
  if (ship.ai === null) throw new Error("the ship has no AI");
  return ship.ai;
}

/**
 * Spawn an escape capsule at `position` with the shuttle AI, due now: at
 * rest, or drifting with `velocity`.
 */
function spawnShuttleCapsule(
  twin: AiWorldTwin,
  position: Vec3,
  velocity: Vec3 = vec(0, 0, 0),
): Entity {
  const model = twin.content.debris?.capsule;
  if (model === undefined) throw new Error("the content has no capsule model");
  const id = spawnCapsule(twin.world, model, {
    position,
    orientation: identity(),
    velocity,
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
  it("should head for the witchpoint for the second between its choice and its next think, then for the station", () => {
    // The entry that chooses sets no destination and asks to think again in a
    // second (`oolite-shuttleAI.js`, last entry, `reconsider: 1`), so the ship
    // flies to the one it has, and Oolite's new capsule has the zero vector
    // (`ShipEntity.h:192`; `launchPodWithCrew:`, `ShipEntity.m:2047-2072`).
    // Arrange: the destination `abandonShip` gives a new capsule.
    const twin = emptyTwin(STATION_EPOCH);
    const capsule = spawnShuttleCapsule(
      twin,
      dockSidePoint(twin, START_DISTANCE),
    );
    capsule.nav.destination = vec(0, 0, 0);

    // Act: to the choice, through the second it asked for, then the tick of the
    // next think, the first one past that second.
    runTwin(twin, SELECT_BOUND_TICKS, () => hasSelected(capsule));
    const selected = hasSelected(capsule);
    runTwin(twin, TICKS_PER_SECOND, () => false);
    const beforeNextThink = structuredClone(capsule.nav);
    runTwin(twin, 1, () => false);

    // Assert
    expect(selected).toBe(true);
    expect(beforeNextThink.behaviour).toBe("FLY_TO_DESTINATION");
    expect(beforeNextThink.destination).toEqual(vec(0, 0, 0));
    expect(capsule.nav.destination).toEqual(twin.layout.station.position);
  });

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

describe("a capsule with the shuttle AI near the planet", () => {
  it("should keep flying to its selected station when it drifts into the planet's near-surface zone, not land", () => {
    // Arrange: 505 m up, drifting down at 50 m/s. The planet is nearer than
    // the 10 km a destination must be away (`oolite-priorityai.js:4279`), so
    // the station is the only candidate whatever the draw.
    const twin = emptyTwin(STATION_EPOCH);
    const { planet, station } = twin.layout;
    const start = abovePlanet(twin, ABOVE_ZONE);
    const down = normalizeVec(sub(planet.position, start));
    const capsule = spawnShuttleCapsule(twin, start, scale(down, DRIFT_SPEED));

    // Act: the drift carries it into the zone while its AI turns it away.
    const behaviours = new Set<string>();
    let lowest = Number.POSITIVE_INFINITY;
    const run = runTwin(twin, NEAR_SURFACE_TICKS, () => {
      behaviours.add(capsule.nav.behaviour);
      lowest = Math.min(
        lowest,
        distanceBetween(capsule.position, planet.position) - planet.radius,
      );
      return false;
    });

    // Assert: it was inside the zone and above the surface.
    expect(lowest).toBeLessThan(NEAR_SURFACE_HEIGHT);
    expect(lowest).toBeGreaterThan(0);
    // It never landed and is still flying.
    expect(behaviours.has("LAND_ON_PLANET")).toBe(false);
    expect(run.removedAt.has(capsule.id)).toBe(false);
    expect(capsule.dead).toBe(false);
    // Its AI still wakes and holds the station, not the planet.
    expect(aiOf(capsule).wakeTick).toBeGreaterThan(0);
    expect(readSlot(aiOf(capsule).params, "stn")).toBe(MAIN_STATION_ID);
    expect(readSlot(aiOf(capsule).params, "pln")).toBeNull();
    // It left the zone on its way to the station.
    expect(
      distanceBetween(capsule.position, planet.position) - planet.radius,
    ).toBeGreaterThan(NEAR_SURFACE_HEIGHT);
    expect(distanceBetween(capsule.position, station.position)).toBeLessThan(
      distanceBetween(start, station.position),
    );
  });

  it(
    'should select the planet, approach it and land, leaving as "landed" without a kill, a hit or debris',
    () => {
      // Arrange
      const twin = emptyTwin(PLANET_EPOCH);
      const planet = twin.layout.planet;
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
      let landingFrom: number | null = null;
      const journey = runTwin(twin, JOURNEY_BOUND_TICKS, (run) => {
        if (
          landingFrom === null &&
          capsule.nav.behaviour === "LAND_ON_PLANET"
        ) {
          landingFrom = distanceBetween(capsule.position, planet.position);
        }
        return run.removedAt.has(capsule.id);
      });

      // Assert: the planet is selected, the station is not (PLANET_EPOCH).
      expect(selectedPlanet).toBe(PLANET_ID);
      expect(selectedStation).toBeNull();
      // It began to land above the surface, under its own AI.
      expect(landingFrom).not.toBeNull();
      expect(landingFrom ?? 0).toBeGreaterThan(planet.radius);
      // It left under the surface, on the step that took it wholly inside
      // the planet (`ShipEntity.m:4981`; the log holds the position before
      // that step). Only the landing takes a ship there: the planet's
      // collision destroys any other ship at the surface.
      expect(journey.removedAt.has(capsule.id)).toBe(true);
      const last = journey.lastPosition.get(capsule.id) ?? capsule.position;
      expect(distanceBetween(last, planet.position)).toBeLessThan(
        planet.radius,
      );
      // WORLD-09: landed, not destroyed.
      expect(
        journey.events.filter(
          (event) => event.kind === "shipDestroyed" || event.kind === "shipHit",
        ),
      ).toEqual([]);
      expect(journey.maxDebris).toBe(debrisBefore);
      expect(twin.combat.standing.kills).toBe(killsBefore);
    },
    SCENARIO_TIMEOUT_MS,
  );
});

describe("the populator's shuttles", () => {
  it("should still give a ship added as shuttle no tree, though its AI is oolite-shuttleAI.js (todo 2026-12-19-population-shuttles-shuttle-tree)", () => {
    // Arrange: `autoAImap.plist` names the shuttle script for the role; the
    // populator's shuttle gate is cut (FIDELITY E-390), so nothing plans one.
    const table = committedAiTrafficContent().ai?.autoAiMap;
    if (table === undefined) throw new Error("no committed AI table");
    const records = committedPopulationRecords();
    const draft = createPlannedShip("shuttle", records, 7, {
      next: () => 0.5,
      nextU32: () => 10,
    });
    if (draft === undefined) throw new Error("no record for shuttle");
    const ships = finishShips([draft]);
    const shipRecords = ships.map((ship) => {
      const record = records.find((entry) => entry.key === ship.recordKey);
      if (record === undefined) throw new Error(`no ${ship.recordKey}`);
      return record;
    });

    // Act
    const tree = priorityTreeOf(ships, shipRecords, 0, table, 7);

    // Assert: the todo's first step is to change this expectation.
    expect(table.get("shuttle")).toBe("oolite-shuttleAI.js");
    expect(tree).toBeNull();
  });
});
