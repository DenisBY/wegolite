// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The launch and landing exits of the WORLD-09 stand-in on a populated world
 * with the AI on (Phase 23, plan 23-30, D-19, D-03, D-04). The docking and
 * jump exits are proven by the trader and escort scenarios beside this file.
 *
 * The world is the Node twin of a `?test=1&ai=1` Lave session
 * (`tests/helpers/ai-world.ts`). The expected outcomes are Oolite's rules,
 * not a run of this port:
 *
 * - a ship launched from the main station flies out of the slot along the
 *   launch vector and clear of the station before its AI starts
 *   (`DockEntity.launchShip:`, `DockEntity.m:804-856`;
 *   `shipLaunchedFromStation`, `ShipEntity.m:2355-2363`, D-04); a trader with
 *   an empty hold finds no profit here (`oolite-priorityai.js:2530-2556`) and
 *   leaves the system by its jump (D-02);
 * - a ship landing near the planet backs down onto it and is removed once it
 *   is wholly inside (`behaviour_land_on_planet:`, `ShipEntity.m:4966-5000`,
 *   `landOnPlanet:`, `:12219-12233`, D-03). No Phase 23 tree lands (the
 *   trader and escort scripts never set `allowPlanetaryLanding`), so the
 *   scenario gives a held ship the order the way `performLandOnPlanet`
 *   leaves it near a surface (`ShipEntityAI.m:419-432`): the LAND_ON_PLANET
 *   behaviour toward the planet's centre;
 * - every exit leaves without dying: no `shipDestroyed`, no cargo or
 *   wreckage, no kill credit (WORLD-09).
 *
 * No world hash is pinned (D-19).
 */

import { describe, expect, it } from "vitest";

import { createFlightScriptAi } from "../../../../src/sim/ai/pilots/flight-script.js";
import { createPriorityAi } from "../../../../src/sim/ai/priority.js";
import { MAX_AI_TICK, TICKS_PER_SECOND } from "../../../../src/sim/ai/time.js";
import {
  add,
  cross,
  identity,
  normalizeVec,
  quatFromUnitVectors,
  scale,
  sub,
  vec,
} from "../../../../src/sim/math.js";
import type { Vec3 } from "../../../../src/sim/math.js";
import { npcStepFactsFor } from "../../../../src/sim/sim.js";
import {
  dockingPortOf,
  launchFromStation,
} from "../../../../src/sim/world/departure.js";
import type { Entity } from "../../../../src/sim/world/entity.js";
import type { EntityId } from "../../../../src/sim/world/ids.js";
import type { SystemLayout } from "../../../../src/sim/world/layout.js";
import { isScanClass } from "../../../../src/sim/world/populate.js";
import type { InertShipRecord } from "../../../../src/sim/world/populate.js";
import { spawnEntity } from "../../../../src/sim/world/world.js";
import {
  aiWorldTwin,
  debrisCount,
  distanceBetween,
  parkPlayer,
  runTwin,
} from "../../../helpers/ai-world.js";
import type { AiWorldTwin, RunLog } from "../../../helpers/ai-world.js";

/** The launched trader's hull. */
const LAUNCH_KEY = "cobra3-trader";

/** The lander's hull. */
const LANDER_KEY = "adder";

/** Leesti (`g0-s55`), a Lave neighbour within a full tank. */
const LEESTI_INDEX = 55;

/** A full NPC tank, 7 light years (`fuel` in tenths). */
const FULL_TANK = 70;

/** How long after its launch the trader must be clear of the station. */
const CLEAR_TICKS = 10 * TICKS_PER_SECOND;

/** Two simulated minutes: the bound of each exit. */
const EXIT_BOUND_TICKS = 2 * 60 * TICKS_PER_SECOND;

/** How high above the surface the lander starts, in metres (`land.test.ts`'s height). */
const LANDER_HEIGHT = 400;

/** How high above the surface a lander starts that must dive to dodge, in metres. */
const DODGE_HEIGHT = 150;

/** A scenario of this file runs many thousand world steps. */
const SCENARIO_TIMEOUT_MS = 120_000;

describe("the WORLD-09 exits on a populated world with the AI on (D-03, D-04)", () => {
  it(
    "should fly a launched trader clear of the station unharmed, then let it leave the system under its own AI",
    () => {
      // Arrange
      const twin = aiWorldTwin();
      parkPlayer(twin);
      const station = twin.layout.station;
      const debrisBefore = debrisCount(twin.world);
      const killsBefore = twin.combat.standing.kills;
      const trader = launchTrader(twin);
      let leastEnergy = trader.energy;

      // Act
      const clear = runTwin(twin, CLEAR_TICKS, () => {
        leastEnergy = Math.min(leastEnergy, trader.energy);
        return false;
      });
      const clearDistance = distanceBetween(trader.position, station.position);
      const exit = runTwin(twin, EXIT_BOUND_TICKS, (run) =>
        run.removedAt.has(trader.id),
      );

      // Assert: clear of the hull, never scraped, still flying.
      expect(clear.removedAt.has(trader.id)).toBe(false);
      expect(clearDistance).toBeGreaterThan(station.radius + trader.radius);
      expect(leastEnergy).toBe(trader.maxEnergy);
      // It left by its jump, far from the station, paying for it.
      expect(exit.removedAt.has(trader.id)).toBe(true);
      expect(trader.fuel).toBeLessThan(FULL_TANK);
      const last = exit.lastPosition.get(trader.id) ?? trader.position;
      expect(distanceBetween(last, station.position)).toBeGreaterThan(
        clearDistance,
      );
      expectLeftWithoutDying(twin, [clear, exit], debrisBefore, killsBefore);
    },
    SCENARIO_TIMEOUT_MS,
  );

  // The planet spares a landing ship on every side (Phase 29, D-01), where
  // Oolite destroys one on the cap that faces the witchpoint. The side view is
  // +y: on +x the planet lies exactly on the spawned ship's right axis, its roll
  // never starts and it never turns, an old steering singularity of an exact
  // pose that has nothing to do with the contact.
  it.each<[side: string, up: ((layout: SystemLayout) => Vec3) | undefined]>([
    ["near the planet", undefined],
    [
      "on the side that faces the witchpoint",
      ({ witchpoint, planet }) => sub(witchpoint.position, planet.position),
    ],
    [
      "on the far side from the witchpoint",
      ({ witchpoint, planet }) => sub(planet.position, witchpoint.position),
    ],
    ["on the planet's +y side", () => vec(0, 1, 0)],
  ])(
    "should land a ship %s onto it, leaving without a kill, debris or credit",
    (_side, up) => {
      // Arrange
      const twin = aiWorldTwin();
      parkPlayer(twin);
      const planet = twin.layout.planet;
      const debrisBefore = debrisCount(twin.world);
      const killsBefore = twin.combat.standing.kills;
      const lander = landingShip(twin, up?.(twin.layout));

      // Act
      const log = runTwin(twin, EXIT_BOUND_TICKS, (run) =>
        run.removedAt.has(lander.id),
      );

      // Assert: it left at the surface.
      expect(log.removedAt.has(lander.id)).toBe(true);
      const last = log.lastPosition.get(lander.id) ?? lander.position;
      expect(distanceBetween(last, planet.position)).toBeLessThan(
        planet.radius + lander.radius,
      );
      expectLeftWithoutDying(twin, [log], debrisBefore, killsBefore);
    },
    SCENARIO_TIMEOUT_MS,
  );

  // D-01a: a ship close above the surface, its nose still at the planet, dodges
  // another ship hanging above it and dives through the surface. One scene has
  // one ship to dodge; in the other a second ship's alert comes during the
  // dodge.
  it.each<[scene: string, others: readonly Neighbour[]]>([
    ["another ship", [{ height: 200, aside: 30 }]],
    [
      "two other ships",
      [
        { height: 200, aside: 30 },
        { height: 100, aside: -80 },
      ],
    ],
  ])(
    "should land a ship that dives into the planet to dodge %s, with no kill, debris or credit",
    (_scene, others) => {
      // Arrange
      const twin = aiWorldTwin();
      parkPlayer(twin);
      const planet = twin.layout.planet;
      const debrisBefore = debrisCount(twin.world);
      const killsBefore = twin.combat.standing.kills;
      const lander = landingShip(twin, undefined, DODGE_HEIGHT);
      lander.orientation = quatFromUnitVectors(
        vec(0, 0, -1),
        normalizeVec(sub(planet.position, lander.position)),
      );
      const hovering = others.map((other) => hoveringShip(twin, other));
      const dodged = new Set<EntityId>();
      let dodges = 0;
      let dodging = false;
      let dodgingInContact = 0;

      // Act
      const log = runTwin(twin, EXIT_BOUND_TICKS, (run) => {
        if (run.removedAt.has(lander.id)) return true;
        const touching =
          distanceBetween(lander.position, planet.position) <
          planet.radius + lander.radius;
        const wasDodging = dodging;
        dodging = lander.nav.behaviour === "AVOID_COLLISION";
        if (dodging && !wasDodging) dodges += 1;
        if (dodging) dodged.add(lander.steer.proximityAlert);
        if (dodging && touching) dodgingInContact += 1;
        return false;
      });

      // Assert: it touched the planet in one dodge of them all, and then left
      // as landed.
      expect(dodges).toBe(1);
      expect([...dodged]).toEqual(expect.arrayContaining(hovering));
      expect(dodgingInContact).toBeGreaterThan(0);
      expect(log.removedAt.has(lander.id)).toBe(true);
      const last = log.lastPosition.get(lander.id) ?? lander.position;
      expect(distanceBetween(last, planet.position)).toBeLessThan(
        planet.radius + lander.radius,
      );
      expectLeftWithoutDying(twin, [log], debrisBefore, killsBefore);
    },
    SCENARIO_TIMEOUT_MS,
  );
});

// Helpers

/** Where a hovering ship is: its height above the surface, and metres aside. */
interface Neighbour {
  readonly height: number;
  readonly aside: number;
}

/** WORLD-09: no `shipDestroyed`, no debris beyond the start, no credit. */
function expectLeftWithoutDying(
  twin: AiWorldTwin,
  logs: readonly RunLog[],
  debrisBefore: number,
  killsBefore: number,
): void {
  for (const log of logs) {
    expect(
      log.events.filter((event) => event.kind === "shipDestroyed"),
    ).toEqual([]);
    expect(log.maxDebris).toBe(debrisBefore);
  }
  expect(twin.combat.standing.kills).toBe(killsBefore);
}

/** The committed NPC record of `key` with a known scan class. */
function recordOf(
  twin: AiWorldTwin,
  key: string,
): InertShipRecord & {
  readonly scanClass: Entity["scanClass"];
} {
  const record = twin.content.records.find((entry) => entry.key === key);
  if (record === undefined || !isScanClass(record.scanClass)) {
    throw new Error(`no ${key} record with a known scan class`);
  }
  return { ...record, scanClass: record.scanClass };
}

/**
 * Launch a trader from the main station's dock now, as `launchShip:` does: an
 * empty hold, a full tank, Lave as its home and Leesti as its destination.
 */
function launchTrader(twin: AiWorldTwin): Entity {
  const port = dockingPortOf(
    twin.layout,
    twin.state.stationAngle,
    npcStepFactsFor(twin.options, twin.combat),
  );
  if (port === undefined) throw new Error("the port facts are incomplete");
  const record = recordOf(twin, LAUNCH_KEY);
  const result = launchFromStation(
    twin.world,
    port,
    twin.state,
    {
      kind: "ship",
      specKey: record.key,
      scanClass: record.scanClass,
      position: twin.layout.station.position,
      orientation: identity(),
      radius: record.radius,
      ai: createPriorityAi("trader", twin.state.tick),
      maxEnergy: record.maxEnergy,
      energyRechargeRate: record.energyRechargeRate,
      role: "trader",
      fuel: FULL_TANK,
      homeSystem: twin.system.systemIndex,
      destinationSystem: LEESTI_INDEX,
    },
    twin.state.tick,
  );
  if (result.kind !== "launched") {
    throw new Error(`the launch did not happen: ${JSON.stringify(result)}`);
  }
  const ship = twin.world.store.get(result.id);
  if (ship === undefined) throw new Error("the launched ship is not live");
  return ship;
}

/**
 * A ship of the lander's hull at rest over the side of the planet that
 * `landingShip` uses by default. It has no pilot, so it never moves.
 */
function hoveringShip(
  twin: AiWorldTwin,
  { height, aside }: Neighbour,
): EntityId {
  const { planet, station } = twin.layout;
  const up = normalizeVec(sub(station.position, planet.position));
  const sideways = normalizeVec(cross(up, vec(0, 1, 0)));
  const record = recordOf(twin, LANDER_KEY);
  const result = spawnEntity(
    twin.world,
    {
      kind: "ship",
      specKey: record.key,
      scanClass: record.scanClass,
      position: add(
        add(planet.position, scale(up, planet.radius + height)),
        scale(sideways, aside),
      ),
      orientation: identity(),
      radius: record.radius,
      speed: 0,
      ai: null,
      maxEnergy: record.maxEnergy,
      energyRechargeRate: record.energyRechargeRate,
    },
    twin.state.tick,
  );
  if (!result.ok) {
    throw new Error(`the hovering ship was refused: ${result.reason}`);
  }
  return result.entity.id;
}

/**
 * A held ship `height` metres above the planet's surface in the direction
 * `toward` from its centre (by default the station's side), given the landing
 * order as `performLandOnPlanet` leaves it there: the LAND_ON_PLANET behaviour
 * toward the planet's centre at desired speed 0. Its pilot never thinks, so
 * nothing but the landing flies it.
 */
function landingShip(
  twin: AiWorldTwin,
  toward: Vec3 = sub(twin.layout.station.position, twin.layout.planet.position),
  height = LANDER_HEIGHT,
): Entity {
  const planet = twin.layout.planet;
  const up = normalizeVec(toward);
  const record = recordOf(twin, LANDER_KEY);
  const ai = createFlightScriptAi(twin.state.tick, { script: "face" });
  const result = spawnEntity(
    twin.world,
    {
      kind: "ship",
      specKey: record.key,
      scanClass: record.scanClass,
      position: add(planet.position, scale(up, planet.radius + height)),
      orientation: identity(),
      radius: record.radius,
      speed: 0,
      ai,
      maxEnergy: record.maxEnergy,
      energyRechargeRate: record.energyRechargeRate,
    },
    twin.state.tick,
  );
  if (!result.ok) throw new Error(`the lander was refused: ${result.reason}`);
  const lander = result.entity;
  const held = lander.ai;
  if (held === null) throw new Error("the lander has no pilot");
  held.nextThinkTick = MAX_AI_TICK;
  lander.nav.behaviour = "LAND_ON_PLANET";
  lander.nav.destination = planet.position;
  lander.nav.desiredSpeed = 0;
  return lander;
}
