// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The main station in the collision stage (Phase 22.2, D-01, WORLD-21, E-135).
 *
 * The station is a collider of the stage like a buoy, with Oolite's rules for
 * it: its own octree and subentities, the layout's mass, the prime of every
 * pair it is in (`CollisionRegion.m:327-340`), the docking corridor's
 * exemption before the octree test, never damaged, moved or destroyed
 * (`StationEntity.m:1159-1173`), and the other body's damage credited to
 * nobody (`normaliseKiller`: the station is not a store ship).
 *
 * The expected damage is the requirement's formula `dam = m_station x v^2 /
 * 5e7` with `v` the closing speed along the line of centres, never a value read
 * back from the stage; the call orders are checked against the independent
 * oracle `collideWithShipReference`.
 */

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  doOctreesCollide,
  resolveCollisions,
} from "../../../src/sim/combat/collide.js";
import { DEFAULT_LASER_MOUNTS } from "../../../src/sim/combat/mounts.js";
import type { HullTable } from "../../../src/sim/combat/hit.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import type { PlayerCombatState } from "../../../src/sim/combat/state.js";
import type { SimEvent } from "../../../src/sim/events.js";
import { portFrame } from "../../../src/sim/dock/port-frame.js";
import { ZERO_INTENT } from "../../../src/sim/flight/controller.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import { stepFlight } from "../../../src/sim/flight/step.js";
import type { StepOptions } from "../../../src/sim/flight/step.js";
import { add, identity, scale, vec } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import { statsFor } from "../../../src/sim/npc/stats.js";
import { stepSim } from "../../../src/sim/sim.js";
import { DT } from "../../../src/sim/time.js";
import type { DebrisContent } from "../../../src/sim/world/debris.js";
import { SHIP_DRIFT_THRUST_FACTOR } from "../../../src/sim/world/drift.js";
import { MAIN_STATION_ID, NO_ENTITY } from "../../../src/sim/world/ids.js";
import type { EntityId } from "../../../src/sim/world/ids.js";
import { stationPose } from "../../../src/sim/world/statics.js";
import {
  createWorld,
  isPristineStaticHealth,
  spawnEntity,
} from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { debrisFixture } from "../../helpers/debris-fixture.js";
import { laveDockGeometry } from "../../helpers/dock-pose.js";
import { fullHullTable } from "../../helpers/hull-table.js";
import { laveFixture } from "../../helpers/lave.js";
import { realNpcFlightTable } from "../../helpers/npc-flight.js";

const { layout, config } = laveFixture();
const HULLS: HullTable = fullHullTable();
const DOCK = laveDockGeometry();
const NPC_FLIGHT = realNpcFlightTable();
const STATION_MASS = 515_483_904;
const PYTHON_ENERGY = 450;

/** The requirement's damage: `m x v^2 / 5e7` (`ShipEntity.m:11089-11090`). */
function ramDamage(mass: number, closingSpeed: number): number {
  return (mass * closingSpeed * closingSpeed) / 50_000_000;
}

interface NpcBoxRecord {
  readonly key: string;
  readonly boundingBox: {
    readonly min: readonly [number, number, number];
    readonly max: readonly [number, number, number];
  };
}

/**
 * The sim tests' debris content with the compiled bounding boxes: the fixture's
 * hulls carry a synthetic box, and the corridor exemption reads the real one.
 */
function realBoxDebris(): DebrisContent {
  const base = debrisFixture();
  const records = JSON.parse(
    readFileSync(
      new URL("../../../src/content/generated/ships-npc.json", import.meta.url),
      "utf8",
    ),
  ) as NpcBoxRecord[];
  const hulls = new Map(base.hulls);
  for (const record of records) {
    const present = hulls.get(record.key);
    if (present === undefined) continue;
    hulls.set(record.key, {
      ...present,
      boundingBox: {
        min: vec(...record.boundingBox.min),
        max: vec(...record.boundingBox.max),
      },
    });
  }
  return { ...base, hulls };
}

const DEBRIS = realBoxDebris();

/** The app's options: hulls with the station, the flight table, debris, the dock. */
function options(hulls: HullTable = HULLS): StepOptions {
  return {
    npcFlight: NPC_FLIGHT,
    dock: DOCK,
    combat: {
      mounts: DEFAULT_LASER_MOUNTS,
      hulls,
      debris: DEBRIS,
      collisions: true,
    },
  };
}

/** A player launched, skipped to flight, at `position` at rest, facing -Z. */
function playerAt(position: Vec3): FlightState {
  const state = initFlightState(layout);
  stepFlight(state, layout, config, ZERO_INTENT, [{ kind: "launch" }], DT);
  stepFlight(state, layout, config, ZERO_INTENT, [{ kind: "skipLaunch" }], DT);
  state.position = position;
  state.orientation = identity();
  state.speed = 0;
  return state;
}

/** The Lave station's centre. */
const CENTRE = layout.station.position;

/**
 * A direction in the port plane, away from the dock axis: the station's hull
 * side, where no corridor lane reaches.
 */
function sideDirection(stationAngle: number): Vec3 {
  return portFrame(layout, stationAngle).i;
}

/**
 * The player far along `dir`'s sign from the station, so the ranking (nearest
 * the player first) puts a body on that side before the station.
 */
function playerFar(dir: Vec3, towardBody: boolean): FlightState {
  const sign = towardBody ? 1 : -1;
  return playerAt(add(CENTRE, scale(dir, sign * 1e7)));
}

/**
 * The largest distance from the station's centre along `dir`, in 0.1 m steps,
 * at which a body of `specKey` at the identity orientation touches the
 * station's octree (the station as the prime, at `stationAngle`).
 */
function firstContactDistance(
  specKey: string,
  dir: Vec3,
  stationAngle: number,
  hulls: HullTable = HULLS,
  stationKey: string = layout.stationKey,
): number {
  const stationHull = hulls.get(stationKey);
  const bodyHull = hulls.get(specKey);
  if (stationHull === undefined || bodyHull === undefined) {
    throw new Error("missing hull");
  }
  const pose = stationPose(layout, stationAngle);
  const start = stationHull.collisionRadius + bodyHull.collisionRadius;
  for (let d = start; d > 0; d -= 0.1) {
    const contact = doOctreesCollide(stationHull, pose, bodyHull, {
      position: add(CENTRE, scale(dir, d)),
      orientation: identity(),
    });
    if (contact !== null) return d;
  }
  throw new Error(`no contact of ${specKey} along the direction`);
}

/** An inert ship of `specKey` at `position`, facing -Z, moving at `velocity`. */
function spawnShip(
  world: World,
  position: Vec3,
  velocity: Vec3,
  specKey = "python",
  maxEnergy = PYTHON_ENERGY,
): EntityId {
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey,
      scanClass: "CLASS_NEUTRAL",
      position,
      orientation: identity(),
      radius: HULLS.get(specKey)?.collisionRadius ?? 30,
      maxEnergy,
      velocity,
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity.id;
}

function entityOf(world: World, id: EntityId) {
  const entity = world.store.get(id);
  if (entity === undefined) throw new Error(`no entity ${id}`);
  return entity;
}

function step(
  player: FlightState,
  world: World,
  combat: PlayerCombatState,
): SimEvent[] {
  return stepSim(
    player,
    world,
    layout,
    config,
    ZERO_INTENT,
    [],
    DT,
    options(),
    combat,
  );
}

function hits(
  events: readonly SimEvent[],
): Extract<SimEvent, { kind: "shipHit" }>[] {
  return events.filter(
    (event): event is Extract<SimEvent, { kind: "shipHit" }> =>
      event.kind === "shipHit",
  );
}

function destroyed(
  events: readonly SimEvent[],
): Extract<SimEvent, { kind: "shipDestroyed" }>[] {
  return events.filter(
    (event): event is Extract<SimEvent, { kind: "shipDestroyed" }> =>
      event.kind === "shipDestroyed",
  );
}

/** The deceleration one tick of the drift pass takes off a python's drift. */
const PYTHON_BRAKE_PER_TICK =
  SHIP_DRIFT_THRUST_FACTOR * statsFor(NPC_FLIGHT, "python").thrust * DT;

describe("an NPC Python rams the Coriolis hull (tracer, D-01)", () => {
  const dir = sideDirection(0);
  const contact = firstContactDistance("python", dir, 0);

  it("is a collider of the stage: the hull side is touched at the measured distance", () => {
    // The scan is the stage's own contact test: outside the distance the
    // octrees do not meet, inside they do.
    const stationHull = HULLS.get(layout.stationKey);
    const pythonHull = HULLS.get("python");
    if (stationHull === undefined || pythonHull === undefined) {
      throw new Error("missing hull");
    }
    const at = (d: number) =>
      doOctreesCollide(stationHull, stationPose(layout, 0), pythonHull, {
        position: add(CENTRE, scale(dir, d)),
        orientation: identity(),
      });
    expect(at(contact)).not.toBeNull();
    expect(at(contact + 1)).toBeNull();
  });

  it.each([
    { name: "ranked before the station", towardBody: true },
    { name: "ranked after the station", towardBody: false },
  ])(
    "at 7 m/s a Python $name takes m_station x v^2 / 5e7, above its 450 energy, and the station takes nothing",
    ({ towardBody }) => {
      const player = playerFar(dir, towardBody);
      const combat = createPlayerCombatState();
      const world = createWorld(7);
      const python = spawnShip(
        world,
        add(CENTRE, scale(dir, contact - 0.2)),
        scale(dir, -7),
      );
      const centreBefore = { ...CENTRE };

      const { records, stats } = resolveCollisions(
        world,
        player,
        combat,
        options(),
        layout,
      );

      expect(stats.contacts).toBe(1);
      // One record, on the Python, from the station; none on the station.
      expect(records).toHaveLength(1);
      const record = records[0];
      expect(record?.kind).toBe("scrape");
      expect(record?.target).toBe(python);
      expect(record?.source).toBe(MAIN_STATION_ID);
      expect(record?.sourcePosition).toEqual(CENTRE);
      const expected = ramDamage(STATION_MASS, 7);
      expect(expected).toBeGreaterThan(PYTHON_ENERGY);
      expect(record?.amount).toBeCloseTo(expected, 3);
      expect(records.some((r) => r.target === MAIN_STATION_ID)).toBe(false);
      // The station is a layout constant and its health is untouched.
      expect(CENTRE).toEqual(centreBefore);
      expect(isPristineStaticHealth(world.staticHealth)).toBe(true);
      expect(world.staticHealth.station).toBe(25000);
    },
  );

  it("through stepSim the Python dies through the one kill path with nobody credited, and no hit targets the station", () => {
    const player = playerFar(dir, false);
    const combat = createPlayerCombatState();
    const world = createWorld(7);
    const python = spawnShip(
      world,
      add(CENTRE, scale(dir, contact - 0.2)),
      scale(dir, -40),
    );

    const events = step(player, world, combat);

    expect(hits(events).map((hit) => [hit.target, hit.source])).toEqual([
      [python, MAIN_STATION_ID],
    ]);
    expect(destroyed(events)).toEqual([
      expect.objectContaining({ id: python, killer: NO_ENTITY }),
    ]);
    expect(world.store.get(python)).toBeUndefined();
    expect(isPristineStaticHealth(world.staticHealth)).toBe(true);
    expect(CENTRE).toEqual(layout.station.position);
  });

  it("at 6 m/s the Python survives with its energy reduced by the formula's amount", () => {
    const player = playerFar(dir, false);
    const combat = createPlayerCombatState();
    const world = createWorld(7);
    const python = spawnShip(
      world,
      add(CENTRE, scale(dir, contact - 0.2)),
      // The drift pass brakes the Python once before the stage reads it.
      scale(dir, -(6 + PYTHON_BRAKE_PER_TICK)),
    );

    const events = step(player, world, combat);

    expect(destroyed(events)).toEqual([]);
    const expected = ramDamage(STATION_MASS, 6);
    expect(expected).toBeLessThan(PYTHON_ENERGY);
    const hit = hits(events).find((h) => h.target === python);
    expect(hit?.source).toBe(MAIN_STATION_ID);
    expect(hit?.amount).toBeCloseTo(expected, 2);
    expect(entityOf(world, python).energy).toBeCloseTo(
      PYTHON_ENERGY - expected,
      2,
    );
    expect(isPristineStaticHealth(world.staticHealth)).toBe(true);
  });
});
