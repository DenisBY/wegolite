// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * A courier short of fuel flies to the sun for it (Phase 30, D-05; AI-16):
 * the trader tree's jump template (`oolite-priorityai.js:6417-6466`) tries
 * the jump on its route, then the skim near the sun, then the flight to the
 * sun when `conditionSunskimPossible` (`:1998-2006`) says it can skim, and
 * `configurationSetDestinationToSunskimStart` (`:4662-4671`) sets the sun's
 * centre at 1.125 radii, cruise speed. Nearer than 1.15 radii it skims
 * across the sun (`configurationSetDestinationToSunskimEnd`, `:4648-4659`,
 * and `behaviourSunskim`, `:3705-3712`) until a scooped tenth fills its tank
 * (`responseComponent_scooping_shipScoopedFuel`, `:6172-6178`), and then
 * jumps on its route.
 *
 * Setup. The populated world of g0-s17 at epoch 1 with the AI on
 * (`aiWorldTwin`), whose moray courier carries insulation 6 (plan 30-08) and
 * too little fuel for its route. The player is parked four scanner ranges
 * off the witchpoint, along the normal of the plane of the witchpoint, the
 * planet and the sun, so it sits on no lane and meets no ship. After 5 s the
 * moray is moved along its own line to the sun to 1.35 radii, as the
 * research's short flights did (`30-RESEARCH.md` 8.3), and the world steps
 * until it is nearer than 1.15 radii, the skim condition `conditionReadyToSunskim`
 * reads (`:1957-1960`), and then on until it has left by witchspace.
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
/** At most 200 s from the skim zone to the jump. */
const SKIM_LIMIT_TICKS = 200 * TICKS_PER_SECOND;
/** A full tank, in tenths. */
const FULL_TANK = 70;
/**
 * The steps from the skim zone to the jump, measured in plan 30-09 (32.8 s):
 * the scooped tenth that fills the tank makes the courier decide again at
 * once (`:6172-6178`), so a lost `shipScoopedFuel` shows here as a later jump.
 */
const SKIM_TO_JUMP_TICKS = 3934;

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
  /** Whether it came nearer than 1.15 radii, and whether it was alive then. */
  readonly reachedSkimZone: boolean;
  readonly aliveAtEnd: boolean;
  /** Every ship that had the sun at 1.125 radii as its destination without the insulation for it. */
  readonly uninsulatedSkimmers: readonly string[];
  /**
   * From the skim zone on: whether it jumped out, after how many steps, and
   * its tank on the step before (the jump spends the route's fuel).
   */
  readonly jumpedOut: boolean;
  readonly skimTicks: number;
  readonly fuelBeforeJump: number;
  /** Its nearest and hottest over the whole flight, the skim included. */
  readonly nearestRadiiInFlight: number;
  readonly hottestInFlight: number;
  /** Every other ship alive from the move to the end whose tank changed. */
  readonly otherTanksChanged: readonly string[];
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

  it("should fill its tank at the sun and leave by witchspace", () => {
    // Assert
    expect(run.jumpedOut).toBe(true);
    expect(run.fuelBeforeJump).toBe(FULL_TANK);
  });

  it("should jump 3,934 steps after it came nearer than 1.15 radii, deciding again as soon as its tank is full", () => {
    // Assert
    expect(run.skimTicks).toBe(SKIM_TO_JUMP_TICKS);
  });

  it("should stay outside the sun and below 256 degrees all the way to the jump", () => {
    // Assert
    expect(run.nearestRadiiInFlight).toBeGreaterThan(1);
    expect(run.hottestInFlight).toBeLessThan(BURN_TEMPERATURE);
  });

  it("should leave the tank of every other ship as it was", () => {
    // Assert
    expect(run.otherTanksChanged).toEqual([]);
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

/** The live ships other than `self`, by id, with their tanks. */
function otherTanks(twin: AiWorldTwin, self: Entity): Map<number, number> {
  const tanks = new Map<number, number>();
  for (const entity of twin.world.store.live) {
    if (entity.dead || entity.kind !== "ship" || entity.id === self.id) {
      continue;
    }
    tanks.set(entity.id, entity.fuel);
  }
  return tanks;
}

/** The ships of `before` still alive in `after` whose tank is not the same. */
function changedTanks(
  before: ReadonlyMap<number, number>,
  after: ReadonlyMap<number, number>,
): string[] {
  const changed: string[] = [];
  for (const [id, fuel] of before) {
    const now = after.get(id);
    if (now !== undefined && now !== fuel) {
      changed.push(`#${String(id)}: ${String(fuel)} -> ${String(now)}`);
    }
  }
  return changed;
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
  const tanksAtMove = otherTanks(twin, courier);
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

  const aliveAtZone = !courier.dead;
  let nearestRadiiInFlight = nearestRadii;
  let hottestInFlight = hottest;
  let jumpedOut = false;
  let skimTicks = 0;
  let fuelBeforeJump = courier.fuel;
  for (let i = 1; i <= SKIM_LIMIT_TICKS && reachedSkimZone; i += 1) {
    fuelBeforeJump = courier.fuel;
    const events = twin.step();
    noteUninsulated(twin, uninsulated);
    const radii = length(sub(courier.position, sun.position)) / sun.radius;
    nearestRadiiInFlight = Math.min(nearestRadiiInFlight, radii);
    hottestInFlight = Math.max(hottestInFlight, courier.temperature);
    if (
      events.some(
        (event) => event.kind === "shipJumpedOut" && event.id === courier.id,
      )
    ) {
      jumpedOut = true;
      skimTicks = i;
      break;
    }
    if (courier.dead) break;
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
    aliveAtEnd: aliveAtZone,
    uninsulatedSkimmers: [...uninsulated],
    jumpedOut,
    skimTicks,
    fuelBeforeJump,
    nearestRadiiInFlight,
    hottestInFlight,
    otherTanksChanged: changedTanks(tanksAtMove, otherTanks(twin, courier)),
  };
}
