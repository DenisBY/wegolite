// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * A courier short of fuel flies to the sun for it (Phase 30, D-05; AI-16):
 * the trader tree's jump template (`oolite-priorityai.js:6417-6466`) tries
 * the jump on its route, then the skim near the sun, then the flight to the
 * sun when `conditionSunskimPossible` (`:1998-2006`) says it can skim, and
 * `configurationSetDestinationToSunskimStart` (`:4662-4671`) sets the sun's
 * centre at 1.125 radii, cruise speed.
 *
 * Setup. The populated world of g0-s17 at epoch 1 with the AI on
 * (`aiWorldTwin`), whose moray courier carries insulation 6 (plan 30-08) and
 * too little fuel for its route. The player is parked four scanner ranges
 * off the witchpoint, along the normal of the plane of the witchpoint, the
 * planet and the sun, so it sits on no lane and meets no ship. After 5 s the
 * moray is moved along its own line to the sun to 1.35 radii, as the
 * research's short flights did (`30-RESEARCH.md` 8.3), and the world steps
 * until it is nearer than 1.15 radii, the skim condition `conditionReadyToSunskim`
 * reads (`:1957-1960`).
 *
 * The scenario is this one courier. It says nothing about couriers in
 * general: a fast courier at a very small sun can touch it, in Oolite as
 * here (`30-RESEARCH.md` 8.3).
 */

import { beforeAll, describe, expect, it } from "vitest";

import { add, cross, length, scale, sub } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import {
  aiWorldTwin,
  maxFlightSpeedOf,
  placePlayerNear,
} from "../../helpers/ai-world.js";
import type { AiWorldTwin } from "../../helpers/ai-world.js";

/** The system and the lifecycle epoch of the scenario. */
const SYSTEM_ID = "g0-s17";
const EPOCH = 1;
/** The courier's hull. */
const COURIER_KEY = "moray";

/** World steps per second. */
const TICKS_PER_SECOND = 120;
/** 5 s: the first decisions of every ship are made. */
const FIRST_DECISIONS_TICKS = 5 * TICKS_PER_SECOND;
/** At most 400 s from 1.35 radii to the skim zone. */
const APPROACH_LIMIT_TICKS = 400 * TICKS_PER_SECOND;

/** `configurationSetDestinationToSunskimStart`'s range, in sun radii (`:4669`). */
const SUNSKIM_START_RADII = 1.125;
/** `conditionReadyToSunskim`'s bound, in sun radii (`:1959`). */
const READY_TO_SUNSKIM_RADII = 1.15;
/** Where the courier is moved to, in sun radii. */
const MOVED_TO_RADII = 1.35;
/** The parked player's distance from the witchpoint: four scanner ranges. */
const PLAYER_OFF_LANES_M = 4 * 25_600;
/** Oolite's hull damage threshold: a ship burns strictly above it. */
const BURN_TEMPERATURE = 256;

/** A scenario of this file runs many thousand world steps. */
const SCENARIO_TIMEOUT_MS = 300_000;

/** What the run saw. */
interface CourierRun {
  /** The moray's fuel in tenths when the world began. */
  readonly fuelAtStart: number;
  /** Its insulation. */
  readonly insulation: number;
  /** Its destination and range after the first decisions, the sun's centre and radius. */
  readonly destinationAt5s: Vec3;
  readonly desiredRangeAt5s: number;
  readonly sunCentre: Vec3;
  readonly sunRadius: number;
  /** The nearest it came, in sun radii, and its hottest temperature, during the approach. */
  readonly nearestRadii: number;
  readonly hottest: number;
  /** Whether it came nearer than 1.15 radii, and whether it was still alive. */
  readonly reachedSkimZone: boolean;
  readonly aliveAtEnd: boolean;
  /** Every ship that had the sun at 1.125 radii as its destination without the insulation for it. */
  readonly uninsulatedSkimmers: readonly string[];
}

describe("a courier short of fuel in g0-s17 at epoch 1 (Phase 30, D-05)", () => {
  let run: CourierRun;

  beforeAll(() => {
    run = flyCourier();
  }, SCENARIO_TIMEOUT_MS);

  it("should start with too little fuel for a jump and the insulation to skim", () => {
    // Assert: the premises of the scenario (conditionSunskimPossible's).
    expect(run.fuelAtStart).toBeLessThan(70);
    expect(run.insulation).toBe(6);
  });

  it("should have the sun's centre at 1.125 radii as its destination after 5 s", () => {
    // Assert
    expect(length(sub(run.destinationAt5s, run.sunCentre))).toBeLessThan(1);
    expect(run.desiredRangeAt5s).toBeCloseTo(
      run.sunRadius * SUNSKIM_START_RADII,
      6,
    );
  });

  it("should come nearer than 1.15 radii from 1.35 radii, outside the sun and below 256 degrees", () => {
    // Assert
    expect(run.reachedSkimZone).toBe(true);
    expect(run.aliveAtEnd).toBe(true);
    expect(run.nearestRadii).toBeLessThan(READY_TO_SUNSKIM_RADII);
    expect(run.nearestRadii).toBeGreaterThan(1);
    expect(run.hottest).toBeLessThan(BURN_TEMPERATURE);
  });

  it("should never send a ship without the insulation for it to the sun", () => {
    // Assert
    expect(run.uninsulatedSkimmers).toEqual([]);
  });
});

// Helpers

/** The live moray courier of the world. */
function courierOf(twin: AiWorldTwin): Entity {
  const courier = twin.world.store.live.find(
    (entity) =>
      !entity.dead &&
      entity.specKey === COURIER_KEY &&
      entity.role === "trader-courier",
  );
  if (courier === undefined) throw new Error("no moray courier in the world");
  return courier;
}

/** Whether `entity` has the sun's centre at 1.125 radii as its destination. */
function headsForSkimStart(entity: Entity, twin: AiWorldTwin): boolean {
  const { sun } = twin.layout;
  return (
    length(sub(entity.nav.destination, sun.position)) < 1 &&
    Math.abs(entity.nav.desiredRange / sun.radius - SUNSKIM_START_RADII) < 1e-9
  );
}

/** `conditionSunskimPossible`'s insulation arm (`:2005`): above 1000 / top speed, or at least 12. */
function insulatedForSkim(entity: Entity, twin: AiWorldTwin): boolean {
  const top = maxFlightSpeedOf(twin, entity.specKey);
  return entity.heatInsulation > 1000 / top || entity.heatInsulation >= 12;
}

/** Record every live ship that heads for the sun without the insulation. */
function noteUninsulated(twin: AiWorldTwin, seen: Set<string>): void {
  for (const entity of twin.world.store.live) {
    if (entity.dead || entity.kind !== "ship") continue;
    if (!headsForSkimStart(entity, twin)) continue;
    if (!insulatedForSkim(entity, twin)) {
      seen.add(`${entity.specKey}#${String(entity.id)}`);
    }
  }
}

/** Park the player off every lane: four scanner ranges along the plane's normal. */
function parkOffLanes(twin: AiWorldTwin): void {
  const { witchpoint, planet, sun } = twin.layout;
  const origin = witchpoint.position;
  const normal = cross(sub(planet.position, origin), sub(sun.position, origin));
  placePlayerNear(
    twin,
    add(origin, scale(normal, PLAYER_OFF_LANES_M / length(normal))),
    0,
  );
}

/** Move `entity` and its escorts so that it lies `radii` sun radii out on its own line. */
function moveAlongItsLine(
  twin: AiWorldTwin,
  entity: Entity,
  radii: number,
): void {
  const { sun } = twin.layout;
  const out = sub(entity.position, sun.position);
  const d = length(out);
  const shift = scale(out, (radii * sun.radius - d) / d);
  for (const ship of twin.world.store.live) {
    if (ship.id === entity.id || ship.ownerId === entity.id) {
      ship.position = add(ship.position, shift);
    }
  }
}

/** Fly the scenario once. */
function flyCourier(): CourierRun {
  const twin = aiWorldTwin({ epoch: EPOCH, systemId: SYSTEM_ID });
  parkOffLanes(twin);
  const { sun } = twin.layout;
  const courier = courierOf(twin);
  const fuelAtStart = courier.fuel;
  const uninsulated = new Set<string>();

  for (let i = 0; i < FIRST_DECISIONS_TICKS; i += 1) {
    twin.step();
    noteUninsulated(twin, uninsulated);
  }
  const destinationAt5s = courier.nav.destination;
  const desiredRangeAt5s = courier.nav.desiredRange;

  moveAlongItsLine(twin, courier, MOVED_TO_RADII);
  let nearestRadii = Infinity;
  let hottest = courier.temperature;
  let reachedSkimZone = false;
  for (let i = 0; i < APPROACH_LIMIT_TICKS && !courier.dead; i += 1) {
    twin.step();
    noteUninsulated(twin, uninsulated);
    const radii = length(sub(courier.position, sun.position)) / sun.radius;
    nearestRadii = Math.min(nearestRadii, radii);
    hottest = Math.max(hottest, courier.temperature);
    if (radii < READY_TO_SUNSKIM_RADII) {
      reachedSkimZone = true;
      break;
    }
  }

  return {
    fuelAtStart,
    insulation: courier.heatInsulation,
    destinationAt5s,
    desiredRangeAt5s,
    sunCentre: sun.position,
    sunRadius: sun.radius,
    nearestRadii,
    hottest,
    reachedSkimZone,
    aliveAtEnd: !courier.dead,
    uninsulatedSkimmers: [...uninsulated],
  };
}
