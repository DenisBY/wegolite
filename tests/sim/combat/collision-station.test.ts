// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The main station in the collision stage (Phase 22.2, D-01, WORLD-21, E-135).
 *
 * The station is a collider of the stage like a buoy, with Oolite's rules for
 * it: its own octree and subentities, the layout's mass, the prime of every
 * pair it is in (`CollisionRegion.m:327-340`), the docking corridor's
 * exemption before the octree test, never damaged, moved or destroyed
 * (`StationEntity.m:1159-1170`), and the other body's damage credited to
 * nobody (`normaliseKiller`: the station is not a store ship).
 *
 * The expected damage is the requirement's formula `dam = m_station x v^2 /
 * 5e7` with `v` the closing speed along the line of centres, never a value read
 * back from the stage; the call orders are checked against the independent
 * oracle `collideWithShipReference`.
 */

import { describe, expect, it } from "vitest";

import { STATION_KINDS } from "../../../src/content/stations.js";
import type { StationKind } from "../../../src/content/stations.js";
import { PLAYER_HULL_KEY } from "../../../src/sim/combat/aim.js";
import { PLAYER_MASS_KG } from "../../../src/sim/combat/constants.js";
import {
  doOctreesCollide,
  resolveCollisions,
  stationContactByOctree,
} from "../../../src/sim/combat/collide.js";
import { DEFAULT_LASER_MOUNTS } from "../../../src/sim/combat/mounts.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import type { PlayerCombatState } from "../../../src/sim/combat/state.js";
import {
  shipIsInDockingCorridor,
  slotTwistedForShip,
} from "../../../src/sim/dock/corridor.js";
import { portFrame } from "../../../src/sim/dock/port-frame.js";
import type { SimEvent } from "../../../src/sim/events.js";
import { ZERO_INTENT } from "../../../src/sim/flight/controller.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import { stepFlight } from "../../../src/sim/flight/step.js";
import type { StepOptions } from "../../../src/sim/flight/step.js";
import {
  add,
  identity,
  length,
  quatFromUnitVectors,
  rotate,
  scale,
  sub,
  vec,
} from "../../../src/sim/math.js";
import type { Quat, Vec3 } from "../../../src/sim/math.js";
import { statsFor } from "../../../src/sim/npc/stats.js";
import { stepSim } from "../../../src/sim/sim.js";
import { DT } from "../../../src/sim/time.js";
import { DEBRIS_MAX_ENERGY } from "../../../src/sim/world/debris.js";
import { MAX_ENTITY_VELOCITY } from "../../../src/sim/world/limits.js";
import { SHIP_DRIFT_THRUST_FACTOR } from "../../../src/sim/world/drift.js";
import {
  MAIN_STATION_ID,
  NO_ENTITY,
  PLAYER_ID,
} from "../../../src/sim/world/ids.js";
import type { EntityId } from "../../../src/sim/world/ids.js";
import { compareZOrder } from "../../../src/sim/world/sorted-lists.js";
import { stationPose } from "../../../src/sim/world/statics.js";
import {
  createWorld,
  isPristineStaticHealth,
  spawnEntity,
} from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { collideWithShipReference } from "../../oracles/combat/response/reference.js";
import {
  FIXTURE_PLATE,
  FIXTURE_POD,
  debrisFixtureWithBoxes,
} from "../../helpers/debris-fixture.js";
import { placeShipInPortFrame } from "../../helpers/dock-pose.js";
import {
  alongFromStation,
  firstContactDistance as firstContact,
  sideDirection as sideDirectionOf,
} from "../../helpers/station-contact.js";
import { laveFixture } from "../../helpers/lave.js";
import { realNpcFlightTable } from "../../helpers/npc-flight.js";
import {
  SCENES,
  playerInFlight as playerAt,
  sceneOptions as options,
} from "../../helpers/station-scene.js";
import type { Scene } from "../../helpers/station-scene.js";

const fixture = laveFixture();
const { config } = fixture;
const NPC_FLIGHT = realNpcFlightTable();
const PYTHON_ENERGY = 450;
const COBRA_ENERGY = 256;

/** The masses of the three kinds, from `ships-client.json` (the plan's table). */
const KIND_MASS: Record<StationKind, number> = {
  coriolis: 515_483_904,
  dodecahedron: 912_357_312,
  icosahedron: 826_313_024,
};

/** The requirement's damage: `m x v^2 / 5e7` (`ShipEntity.m:11089-11090`). */
function ramDamage(mass: number, closingSpeed: number): number {
  return (mass * closingSpeed * closingSpeed) / 50_000_000;
}

const DEBRIS = debrisFixtureWithBoxes();

const LAVE = SCENES.coriolis;

/** The station-contact helpers, bound to a scene's layout. */
function sideDirection(scene: Scene, stationAngle: number): Vec3 {
  return sideDirectionOf(scene.layout, stationAngle);
}

function along(scene: Scene, dir: Vec3, d: number): Vec3 {
  return alongFromStation(scene.layout, dir, d);
}

/**
 * The player far along `dir` from the station, on the body's side or opposite
 * it, so the ranking (nearest the player first) puts a body on that side before
 * or after the station.
 */
function playerFar(
  scene: Scene,
  dir: Vec3,
  bodyIsNearer: boolean,
): FlightState {
  return playerAt(scene, along(scene, dir, (bodyIsNearer ? 1 : -1) * 1e7));
}

function firstContactDistance(
  scene: Scene,
  specKey: string,
  dir: Vec3,
  stationAngle: number,
): number {
  return firstContact(scene.layout, scene.hulls, specKey, dir, stationAngle);
}

/** An inert ship of `specKey` at `position`, moving at `velocity`. */
function spawnShip(
  scene: Scene,
  world: World,
  position: Vec3,
  velocity: Vec3,
  specKey = "python",
  maxEnergy = PYTHON_ENERGY,
  orientation: Quat = identity(),
): EntityId {
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey,
      scanClass: "CLASS_NEUTRAL",
      position,
      orientation,
      radius: scene.hulls.get(specKey)?.collisionRadius ?? 30,
      maxEnergy,
      velocity,
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity.id;
}

/** A pod (`barrel`) or an alloy plate (`alloy`) moving at `velocity`. */
function spawnPiece(
  world: World,
  specKey: "barrel" | "alloy",
  position: Vec3,
  velocity: Vec3,
): EntityId {
  const model = specKey === "barrel" ? FIXTURE_POD : FIXTURE_PLATE;
  const result = spawnEntity(
    world,
    {
      kind: "cargo",
      specKey,
      scanClass: "CLASS_CARGO",
      position,
      orientation: identity(),
      radius: model.radius,
      maxEnergy: DEBRIS_MAX_ENERGY,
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
  scene: Scene,
  player: FlightState,
  world: World,
  combat: PlayerCombatState,
): SimEvent[] {
  return stepSim(
    player,
    world,
    scene.layout,
    config,
    ZERO_INTENT,
    [],
    DT,
    options(scene),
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

const tuple = (v: Vec3): [number, number, number] => [v.x, v.y, v.z];
const floatTuple = (v: Vec3): [number, number, number] => [
  Math.fround(v.x),
  Math.fround(v.y),
  Math.fround(v.z),
];

describe("an NPC Python rams the Coriolis hull (tracer, D-01)", () => {
  const scene = LAVE;
  const { layout } = scene;
  const dir = sideDirection(scene, 0);
  const contact = firstContactDistance(scene, "python", dir, 0);

  it("is a collider of the stage: the hull side is touched at the measured distance", () => {
    // The scan is the stage's own contact test: outside the distance the
    // octrees do not meet, inside they do.
    const stationHull = scene.hulls.get(layout.stationKey);
    const pythonHull = scene.hulls.get("python");
    if (stationHull === undefined || pythonHull === undefined) {
      throw new Error("missing hull");
    }
    const at = (d: number) =>
      doOctreesCollide(stationHull, stationPose(layout, 0), pythonHull, {
        position: along(scene, dir, d),
        orientation: identity(),
      });
    expect(at(contact)).not.toBeNull();
    expect(at(contact + 1)).toBeNull();
  });

  it.each([
    { name: "ranked before the station", bodyIsNearer: true },
    { name: "ranked after the station", bodyIsNearer: false },
  ])(
    "at 7 m/s a Python $name takes m_station x v^2 / 5e7, above its 450 energy, and the station takes nothing",
    ({ bodyIsNearer }) => {
      const player = playerFar(scene, dir, bodyIsNearer);
      const combat = createPlayerCombatState();
      const world = createWorld(7);
      const python = spawnShip(
        scene,
        world,
        along(scene, dir, contact - 0.2),
        scale(dir, -7),
      );
      const centreBefore = { ...layout.station.position };

      const { records, stats } = resolveCollisions(
        world,
        player,
        combat,
        options(scene),
        layout,
      );

      expect(stats.contacts).toBe(1);
      // One record, on the Python, from the station; none on the station.
      expect(records).toHaveLength(1);
      const record = records[0];
      expect(record?.kind).toBe("scrape");
      expect(record?.target).toBe(python);
      expect(record?.source).toBe(MAIN_STATION_ID);
      expect(record?.sourcePosition).toEqual(layout.station.position);
      const expected = ramDamage(KIND_MASS.coriolis, 7);
      expect(expected).toBeGreaterThan(PYTHON_ENERGY);
      expect(record?.amount).toBeCloseTo(expected, 3);
      expect(records.some((r) => r.target === MAIN_STATION_ID)).toBe(false);
      // The station is a layout constant and its health is untouched.
      expect(layout.station.position).toEqual(centreBefore);
      expect(isPristineStaticHealth(world.staticHealth)).toBe(true);
      expect(world.staticHealth.station).toBe(25000);
    },
  );

  it("through stepSim the Python dies through the one kill path with nobody credited, and no hit targets the station", () => {
    const player = playerFar(scene, dir, false);
    const combat = createPlayerCombatState();
    const world = createWorld(7);
    const python = spawnShip(
      scene,
      world,
      along(scene, dir, contact - 0.2),
      scale(dir, -40),
    );

    const events = step(scene, player, world, combat);

    expect(hits(events).map((hit) => [hit.target, hit.source])).toEqual([
      [python, MAIN_STATION_ID],
    ]);
    expect(destroyed(events)).toEqual([
      expect.objectContaining({ id: python, killer: NO_ENTITY }),
    ]);
    expect(world.store.get(python)).toBeUndefined();
    expect(isPristineStaticHealth(world.staticHealth)).toBe(true);
  });

  it("at 6 m/s the Python survives with its energy reduced by the formula's amount", () => {
    const player = playerFar(scene, dir, false);
    const combat = createPlayerCombatState();
    const world = createWorld(7);
    const python = spawnShip(
      scene,
      world,
      along(scene, dir, contact - 0.2),
      // The drift pass brakes the Python once before the stage reads it.
      scale(dir, -(6 + PYTHON_BRAKE_PER_TICK)),
    );

    const events = step(scene, player, world, combat);

    expect(destroyed(events)).toEqual([]);
    const expected = ramDamage(KIND_MASS.coriolis, 6);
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

describe("pods and plates take the station's damage", () => {
  const scene = LAVE;
  const dir = sideDirection(scene, 0);

  it.each([
    { specKey: "barrel" as const, name: "a cargo pod" },
    { specKey: "alloy" as const, name: "an alloy plate" },
  ])(
    "$name at 0.5 m/s into the hull takes m_station x v^2 / 5e7, far above its energy of 1",
    ({ specKey }) => {
      const contact = firstContactDistance(scene, specKey, dir, 0);
      const player = playerFar(scene, dir, false);
      const world = createWorld(7);
      const piece = spawnPiece(
        world,
        specKey,
        along(scene, dir, contact - 0.1),
        scale(dir, -0.5),
      );

      const { records } = resolveCollisions(
        world,
        player,
        createPlayerCombatState(),
        options(scene),
        scene.layout,
      );

      expect(records).toHaveLength(1);
      expect(records[0]?.target).toBe(piece);
      expect(records[0]?.source).toBe(MAIN_STATION_ID);
      const expected = ramDamage(KIND_MASS.coriolis, 0.5);
      expect(expected).toBeGreaterThan(DEBRIS_MAX_ENERGY);
      expect(records[0]?.amount).toBeCloseTo(expected, 3);
    },
  );

  it.each([
    { specKey: "barrel" as const, name: "a cargo pod" },
    { specKey: "alloy" as const, name: "an alloy plate" },
  ])("$name dies through the kill path", ({ specKey }) => {
    const contact = firstContactDistance(scene, specKey, dir, 0);
    const player = playerFar(scene, dir, false);
    const combat = createPlayerCombatState();
    const world = createWorld(7);
    const piece = spawnPiece(
      world,
      specKey,
      along(scene, dir, contact - 0.1),
      scale(dir, -3),
    );

    const events = step(scene, player, world, combat);

    // The station's hit, then the kill: a pod or plate dies silently (no
    // `shipDestroyed`, `killShip`), so the store and the hit are the witness.
    expect(hits(events).map((hit) => [hit.target, hit.source])).toEqual([
      [piece, MAIN_STATION_ID],
    ]);
    expect(destroyed(events)).toEqual([]);
    expect(world.store.get(piece)).toBeUndefined();
    expect(isPristineStaticHealth(world.staticHealth)).toBe(true);
  });
});

describe("the call order is the rank order (research Pitfall 3)", () => {
  const scene = LAVE;
  const { layout } = scene;
  const dir = sideDirection(scene, 0);
  const contact = firstContactDistance(scene, "cobra3-trader", dir, 0);
  const SPEED = 4;
  const cobraMass = 214_737.6875;

  function cobraRam(bodyIsNearer: boolean) {
    const player = playerFar(scene, dir, bodyIsNearer);
    const world = createWorld(7);
    const position = along(scene, dir, contact - 0.2);
    const cobra = spawnShip(
      scene,
      world,
      position,
      scale(dir, -SPEED),
      "cobra3-trader",
      COBRA_ENERGY,
    );
    const entity = entityOf(world, cobra);
    const before = {
      velocity: { ...entity.velocity },
      position: { ...position },
    };
    const { records } = resolveCollisions(
      world,
      player,
      createPlayerCombatState(),
      options(scene),
      layout,
    );
    return { entity, before, records };
  }

  /** `a` and `b` agree to the 1e-9 the plan allows. */
  function expectVec(actual: Vec3, expected: readonly number[]): void {
    expect(actual.x).toBeCloseTo(expected[0] ?? NaN, 9);
    expect(actual.y).toBeCloseTo(expected[1] ?? NaN, 9);
    expect(actual.z).toBeCloseTo(expected[2] ?? NaN, 9);
  }

  it("a ship ranked before the station rebounds along the line of centres, as collideWithShip predicts", () => {
    const { entity, before, records } = cobraRam(true);
    const expected = collideWithShipReference({
      dt: DT,
      self: {
        position: tuple(before.position),
        velocity: floatTuple(before.velocity),
        mass: Math.fround(cobraMass),
        energy: COBRA_ENERGY,
        destroyable: true,
      },
      other: {
        position: tuple(layout.station.position),
        velocity: [0, 0, 0],
        mass: Math.fround(KIND_MASS.coriolis),
        energy: Math.fround(25000),
        destroyable: false,
        isSubentityOf: null,
      },
    });
    expect(expected.outcome).toBe("collided");
    expect(records).toHaveLength(1);
    expect(records[0]?.amount).toBeCloseTo(expected.dam1, 3);
    expectVec(entity.velocity, [
      before.velocity.x + expected.dv1[0],
      before.velocity.y + expected.dv1[1],
      before.velocity.z + expected.dv1[2],
    ]);
    expectVec(entity.position, [
      before.position.x + expected.dp1[0],
      before.position.y + expected.dp1[1],
      before.position.z + expected.dp1[2],
    ]);
    // The rebound leaves the station at the elastic speed v x sqrt(m_station
    // / m_ship) less the 4 m/s it came in at: about 192 m/s away from the hull.
    const away =
      entity.velocity.x * dir.x +
      entity.velocity.y * dir.y +
      entity.velocity.z * dir.z;
    expect(away).toBeCloseTo(
      SPEED * Math.sqrt(KIND_MASS.coriolis / cobraMass) - SPEED,
      3,
    );
  });

  it("a ship ranked after the station is stopped along the line of centres, as collideWithShip predicts", () => {
    const { entity, before, records } = cobraRam(false);
    const expected = collideWithShipReference({
      dt: DT,
      self: {
        position: tuple(layout.station.position),
        velocity: [0, 0, 0],
        mass: Math.fround(KIND_MASS.coriolis),
        energy: Math.fround(25000),
        destroyable: false,
      },
      other: {
        position: tuple(before.position),
        velocity: floatTuple(before.velocity),
        mass: Math.fround(cobraMass),
        energy: COBRA_ENERGY,
        destroyable: true,
        isSubentityOf: null,
      },
    });
    expect(expected.outcome).toBe("collided");
    expect(records).toHaveLength(1);
    expect(records[0]?.amount).toBeCloseTo(expected.dam2, 3);
    expectVec(entity.velocity, [
      before.velocity.x + expected.dvOtherBody[0],
      before.velocity.y + expected.dvOtherBody[1],
      before.velocity.z + expected.dvOtherBody[2],
    ]);
    expectVec(entity.position, [
      before.position.x + expected.dpOther[0],
      before.position.y + expected.dpOther[1],
      before.position.z + expected.dpOther[2],
    ]);
    // Stopped: the station's own call takes the ship's closing speed off it.
    expect(
      Math.hypot(entity.velocity.x, entity.velocity.y, entity.velocity.z),
    ).toBeLessThan(1e-4);
  });
});

describe("the docking corridor exempts before the narrow phase", () => {
  const scene = LAVE;
  const { layout, dock } = scene;

  interface Pose {
    readonly position: Vec3;
    readonly orientation: Quat;
  }

  function cobraAt(pose: Pose) {
    const world = createWorld(7);
    const cobra = spawnShip(
      scene,
      world,
      pose.position,
      scale(portFrame(layout, 0).k, -10),
      "cobra3-trader",
      COBRA_ENERGY,
      pose.orientation,
    );
    const player = playerFar(scene, sideDirection(scene, 0), false);
    const before = { ...entityOf(world, cobra).velocity };
    const outcome = resolveCollisions(
      world,
      player,
      createPlayerCombatState(),
      options(scene),
      layout,
    );
    return { world, cobra, before, ...outcome };
  }

  function exempt(pose: Pose): boolean {
    return shipIsInDockingCorridor(layout, 0, dock, pose, dock.ship, false);
  }

  it("a Cobra trader in the slot-matched lane, moving inward, makes no narrow test and no record", () => {
    const pose = placeShipInPortFrame(layout, dock, {
      nosePastPlane: 30,
      rollFromMatched: 0,
      lateral: 0,
    });
    expect(exempt(pose)).toBe(true);
    const { stats, records, world, cobra, before } = cobraAt(pose);
    expect(records).toEqual([]);
    expect(stats.contacts).toBe(0);
    expect(stats.narrowTests).toBe(0);
    expect(entityOf(world, cobra).velocity).toEqual(before);
  });

  it("the same ship wings-across with its nose inside makes a narrow test", () => {
    const pose = placeShipInPortFrame(layout, dock, {
      nosePastPlane: 20,
      rollFromMatched: Math.PI / 2,
      lateral: 0,
    });
    expect(exempt(pose)).toBe(false);
    const { stats } = cobraAt(pose);
    expect(stats.narrowTests).toBeGreaterThanOrEqual(1);
  });

  it("a ship inside the 1.5 x footprint with its nose outside the mouth plane is exempt", () => {
    const pose = placeShipInPortFrame(layout, dock, {
      nosePastPlane: -30,
      rollFromMatched: Math.PI / 2,
      lateral: 0,
    });
    expect(exempt(pose)).toBe(true);
    const { stats, records } = cobraAt(pose);
    expect(stats.narrowTests).toBe(0);
    expect(records).toEqual([]);
  });

  it("the player in the lane makes no narrow test; 300 m to the side of it, 120 m in front of the mouth, it does and touches nothing", () => {
    const lane = placeShipInPortFrame(layout, dock, {
      nosePastPlane: 30,
      rollFromMatched: 0,
      lateral: 0,
    });
    const inLane = playerAt(scene, lane.position, lane.orientation);
    const laneResult = resolveCollisions(
      createWorld(7),
      inLane,
      createPlayerCombatState(),
      options(scene),
      layout,
    );
    expect(laneResult.stats.narrowTests).toBe(0);
    expect(laneResult.records).toEqual([]);

    const side = placeShipInPortFrame(layout, dock, {
      nosePastPlane: -120,
      rollFromMatched: 0,
      lateral: 300,
    });
    const beside = playerAt(scene, side.position, side.orientation);
    const sideResult = resolveCollisions(
      createWorld(7),
      beside,
      createPlayerCombatState(),
      options(scene),
      layout,
    );
    expect(sideResult.stats.narrowTests).toBeGreaterThanOrEqual(1);
    expect(sideResult.stats.contacts).toBe(0);
    expect(sideResult.records).toEqual([]);
  });

  it("a pod in the lane is exempt (its corridor box, plan 23-28): it makes no narrow test", () => {
    const lane = placeShipInPortFrame(layout, dock, {
      nosePastPlane: 30,
      rollFromMatched: 0,
      lateral: 0,
    });
    const world = createWorld(7);
    spawnPiece(world, "barrel", lane.position, vec(0, 0, 0));
    const player = playerFar(scene, sideDirection(scene, 0), false);
    const { stats } = resolveCollisions(
      world,
      player,
      createPlayerCombatState(),
      options(scene),
      layout,
    );
    expect(stats.narrowTests).toBe(0);
  });

  it("without the dock geometry no body is exempt", () => {
    const pose = placeShipInPortFrame(layout, dock, {
      nosePastPlane: 30,
      rollFromMatched: 0,
      lateral: 0,
    });
    const world = createWorld(7);
    spawnShip(
      scene,
      world,
      pose.position,
      vec(0, 0, 0),
      "cobra3-trader",
      COBRA_ENERGY,
      pose.orientation,
    );
    const player = playerFar(scene, sideDirection(scene, 0), false);
    const { stats } = resolveCollisions(
      world,
      player,
      createPlayerCombatState(),
      options(scene, false),
      layout,
    );
    expect(stats.narrowTests).toBeGreaterThanOrEqual(1);
  });
});

describe("every station kind", () => {
  it.each(STATION_KINDS)(
    "%s: a hull-side ram damages the ship with that kind's own mass",
    (kind) => {
      const scene = SCENES[kind];
      const dir = sideDirection(scene, 0);
      const contact = firstContactDistance(scene, "python", dir, 0);
      expect(scene.layout.stationMass).toBe(KIND_MASS[kind]);
      const world = createWorld(7);
      spawnShip(scene, world, along(scene, dir, contact - 0.2), scale(dir, -3));
      const { records } = resolveCollisions(
        world,
        playerFar(scene, dir, false),
        createPlayerCombatState(),
        options(scene),
        scene.layout,
      );
      expect(records).toHaveLength(1);
      expect(records[0]?.source).toBe(MAIN_STATION_ID);
      expect(records[0]?.amount).toBeCloseTo(ramDamage(KIND_MASS[kind], 3), 3);
    },
  );

  it.each([450, 600])(
    "the Dodecahedron makes no contact with a Cobra trader %i m to the side of the dock axis in front of its mouth plane",
    (lateral) => {
      const scene = SCENES.dodecahedron;
      const { layout, dock } = scene;
      const roll = slotTwistedForShip(dock.port, {
        width: dock.ship.max.x - dock.ship.min.x,
        height: dock.ship.max.y - dock.ship.min.y,
      })
        ? 0
        : Math.PI / 2;
      for (const sign of [1, -1]) {
        const pose = placeShipInPortFrame(layout, dock, {
          nosePastPlane: -30,
          rollFromMatched: roll,
          lateral: sign * lateral,
        });
        const world = createWorld(7);
        spawnShip(
          scene,
          world,
          pose.position,
          vec(0, 0, 0),
          "cobra3-trader",
          COBRA_ENERGY,
          pose.orientation,
        );
        const { stats, records } = resolveCollisions(
          world,
          playerFar(scene, sideDirection(scene, 0), false),
          createPlayerCombatState(),
          options(scene),
          layout,
        );
        // The pair is tested (the spheres overlap) and the octrees do not meet.
        expect(stats.narrowTests).toBeGreaterThanOrEqual(1);
        expect(stats.contacts).toBe(0);
        expect(records).toEqual([]);
      }
    },
  );
});

describe("stationContactByOctree", () => {
  const { layout } = LAVE;

  it("is true with collisions on and both hulls in the table", () => {
    expect(stationContactByOctree(options(LAVE), layout)).toBe(true);
  });

  it("is false with collisions off or absent, with no options, or without either hull", () => {
    const base = options(LAVE);
    const combat = base.combat;
    if (combat === undefined) throw new Error("no combat options");
    expect(
      stationContactByOctree(
        { ...base, combat: { ...combat, collisions: false } },
        layout,
      ),
    ).toBe(false);
    expect(
      stationContactByOctree(
        {
          ...base,
          combat: {
            mounts: DEFAULT_LASER_MOUNTS,
            hulls: LAVE.hulls,
            debris: DEBRIS,
          },
        },
        layout,
      ),
    ).toBe(false);
    expect(stationContactByOctree(undefined, layout)).toBe(false);
    expect(stationContactByOctree({}, layout)).toBe(false);

    const withoutStation = new Map(LAVE.hulls);
    withoutStation.delete(layout.stationKey);
    expect(
      stationContactByOctree(
        { ...base, combat: { ...combat, hulls: withoutStation } },
        layout,
      ),
    ).toBe(false);
    const withoutPlayer = new Map(LAVE.hulls);
    withoutPlayer.delete(PLAYER_HULL_KEY);
    expect(
      stationContactByOctree(
        { ...base, combat: { ...combat, hulls: withoutPlayer } },
        layout,
      ),
    ).toBe(false);
  });
});

describe("what is and is not gathered", () => {
  const scene = LAVE;
  const { layout } = scene;

  it("the launching player and the station make no pair (A3)", () => {
    const launching = initFlightState(layout);
    stepFlight(
      launching,
      layout,
      config,
      ZERO_INTENT,
      [{ kind: "launch" }],
      DT,
    );
    expect(launching.mode).toBe("launching");
    const flying = playerAt(scene, launching.position);
    const world = createWorld(7);
    const before = { ...launching.drift };
    const asLaunching = resolveCollisions(
      world,
      launching,
      createPlayerCombatState(),
      options(scene),
      layout,
    );
    const asFlying = resolveCollisions(
      world,
      flying,
      createPlayerCombatState(),
      options(scene),
      layout,
    );
    // The in-flight player is one collider more than the launching one.
    expect(asFlying.stats.colliders).toBe(asLaunching.stats.colliders + 1);
    expect(asLaunching.records).toEqual([]);
    expect(launching.drift).toEqual(before);
  });

  it("without a layout the station is not gathered: a ship at its centre is untouched", () => {
    const world = createWorld(7);
    const ship = spawnShip(
      scene,
      world,
      layout.station.position,
      vec(0, 0, 40),
    );
    const player = playerFar(scene, sideDirection(scene, 0), false);
    const { records } = resolveCollisions(
      world,
      player,
      createPlayerCombatState(),
      options(scene),
    );
    expect(records).toEqual([]);
    expect(entityOf(world, ship).velocity).toEqual(vec(0, 0, 40));
  });
});

// --- Plan 22.2-07: the player's contact with the station (D-04, D-06, D-06a) ---

/** The player's forward shield at full charge, and its energy bank. */
const FORWARD_SHIELD = 128;
const PLAYER_BANK = 256;

/** The orientation whose nose (-Z) points along `toward`. */
function noseAlong(toward: Vec3): Quat {
  return quatFromUnitVectors(vec(0, 0, -1), toward);
}

/**
 * The largest distance from the station's centre along `dir`, in 0.1 m steps,
 * at which the player's hull, its nose to the centre, touches the station's
 * octree at station angle 0 (the stage's own test, the station as the prime).
 */
function playerContactDistance(scene: Scene, dir: Vec3): number {
  const stationHull = scene.hulls.get(scene.layout.stationKey);
  const playerHull = scene.hulls.get(PLAYER_HULL_KEY);
  if (stationHull === undefined || playerHull === undefined) {
    throw new Error("a hull is missing from the table");
  }
  const orientation = noseAlong(scale(dir, -1));
  const pose = stationPose(scene.layout, 0);
  const start = stationHull.collisionRadius + playerHull.collisionRadius;
  for (let d = start; d > 0; d -= 0.1) {
    const contact = doOctreesCollide(stationHull, pose, playerHull, {
      position: along(scene, dir, d),
      orientation,
    });
    if (contact !== null) return d;
  }
  throw new Error("the player never touches the station along dir");
}

/** One player ramming scene: the player flies at `speed` straight at the station. */
interface Ram {
  readonly player: FlightState;
  readonly combat: PlayerCombatState;
  readonly world: World;
  /** The unit vector from the station's centre out to the player. */
  readonly dir: Vec3;
}

/**
 * The player in flight 0.1 m outside the first contact on the hull side, nose
 * to the station's centre, at `speed` (the engine holds it with no input), with
 * the dock latch armed as it is once a ship is out in flight.
 */
function playerRam(scene: Scene, speed: number): Ram {
  const dir = sideDirection(scene, 0);
  const contact = playerContactDistance(scene, dir);
  const player = playerAt(
    scene,
    along(scene, dir, contact + 0.1),
    noseAlong(scale(dir, -1)),
  );
  player.stationAngle = 0;
  player.dockArmed = true;
  player.speed = speed;
  return {
    player,
    combat: createPlayerCombatState(),
    world: createWorld(7),
    dir,
  };
}

/** What a ram run saw: every event, the first contact's tick and the pose before it. */
interface RamRun {
  readonly events: SimEvent[];
  readonly contactTick: number;
  /** The player's position, orientation and speed before the contact tick. */
  readonly before: { position: Vec3; orientation: Quat; speed: number };
}

/**
 * Step until the tick on which the player takes a hit, bounces or dies (at most
 * `maxTicks`), then `after` more ticks. `events` holds every event of the run.
 */
function runRam(
  scene: Scene,
  ram: Ram,
  stepOptions: StepOptions,
  after = 0,
  maxTicks = 600,
): RamRun {
  const events: SimEvent[] = [];
  let contactTick = -1;
  let before = {
    position: ram.player.position,
    orientation: ram.player.orientation,
    speed: ram.player.speed,
  };
  for (let tick = 0; tick < maxTicks; tick += 1) {
    if (contactTick < 0) {
      before = {
        position: { ...ram.player.position },
        orientation: ram.player.orientation,
        speed: ram.player.speed,
      };
    }
    const made = stepSim(
      ram.player,
      ram.world,
      scene.layout,
      config,
      ZERO_INTENT,
      [],
      DT,
      stepOptions,
      ram.combat,
    );
    events.push(...made);
    if (contactTick < 0) {
      if (
        made.some(
          (event) =>
            event.kind === "bounce" ||
            event.kind === "playerDestroyed" ||
            (event.kind === "shipHit" && event.target === PLAYER_ID),
        )
      ) {
        contactTick = tick;
      }
    }
    if (contactTick >= 0 && tick - contactTick >= after) break;
  }
  return { events, contactTick, before };
}

function bounces(events: readonly SimEvent[]): SimEvent[] {
  return events.filter((event) => event.kind === "bounce");
}

function playerHit(events: readonly SimEvent[]) {
  return hits(events).find((hit) => hit.target === PLAYER_ID);
}

function alongDir(v: Vec3, dir: Vec3): number {
  return v.x * dir.x + v.y * dir.y + v.z * dir.z;
}

describe("the player rams the Coriolis hull with hulls loaded (tracer, D-04, D-05, DOCK-09)", () => {
  const scene = LAVE;
  /** The player's lethal closing speed: sqrt((128 + 256) x 5e7 / m_station). */
  const LETHAL = Math.sqrt(
    ((FORWARD_SHIELD + PLAYER_BANK) * 50_000_000) / KIND_MASS.coriolis,
  );

  it("the lethal speed is the formula's 6.10 m/s", () => {
    expect(LETHAL).toBeCloseTo(6.1, 1);
  });

  it("at 7 m/s the ship dies, the death names the station, and no box bounce happens", () => {
    expect(7).toBeGreaterThan(LETHAL);
    const ram = playerRam(scene, 7);
    const { events, contactTick } = runRam(scene, ram, options(scene));

    expect(contactTick).toBeGreaterThanOrEqual(0);
    expect(bounces(events)).toEqual([]);
    const deaths = events.filter((event) => event.kind === "playerDestroyed");
    expect(deaths).toHaveLength(1);
    expect(deaths[0]).toEqual(
      expect.objectContaining({
        cause: { damage: "scrape", culprit: scene.layout.stationKey },
      }),
    );
    expect(ram.player.mode).toBe("dead");
  });

  it("at 3 m/s the ship survives, loses the forward shield by m_station x v^2 / 5e7, rebounds away and has no box bounce", () => {
    const ram = playerRam(scene, 3);
    const { events, contactTick } = runRam(scene, ram, options(scene), 60);

    expect(contactTick).toBeGreaterThanOrEqual(0);
    expect(bounces(events)).toEqual([]);
    expect(ram.player.mode).toBe("inFlight");
    expect(ram.player.bounceCount).toBe(0);
    const hit = playerHit(events);
    expect(hit?.source).toBe(MAIN_STATION_ID);
    const expected = ramDamage(KIND_MASS.coriolis, 3);
    expect(expected).toBeLessThan(FORWARD_SHIELD);
    // The nose points along the line of centres, so the closing speed is the
    // speed (the station's roll turns the line by about a hundredth of a radian
    // while the player closes the 0.1 m).
    expect(Math.abs((hit?.amount ?? 0) - expected) / expected).toBeLessThan(
      2e-3,
    );
    expect(hit?.shield).toBe(true);
    // The shield carried it all; the recharge of the 60 ticks after gives about
    // a point back, never more than two.
    expect(ram.combat.energy).toBe(PLAYER_BANK);
    const shieldLost = FORWARD_SHIELD - ram.combat.fwdShield;
    expect(shieldLost).toBeLessThanOrEqual(expected + 1e-9);
    expect(shieldLost).toBeGreaterThan(expected - 2);
    // Away from the station: the rebound reverses the closing velocity, and
    // 60 ticks later the ship is clear of the hull and was hit once.
    expect(alongDir(ram.player.drift, ram.dir)).toBeGreaterThan(0);
    expect(
      length(sub(ram.player.position, scene.layout.station.position)),
    ).toBeGreaterThan(playerContactDistance(scene, ram.dir));
    expect(hits(events).filter((h) => h.target === PLAYER_ID)).toHaveLength(1);
  });

  it("the same 3 m/s approach with the station hull missing is the box's: one bounce and no shield loss", () => {
    const withoutStation = new Map(scene.hulls);
    withoutStation.delete(scene.layout.stationKey);
    const ram = playerRam(scene, 3);
    // The run stops on the first contact tick: the box answers with the one
    // bounce event of that tick.
    const { events, contactTick } = runRam(
      scene,
      ram,
      options(scene, true, withoutStation),
    );

    expect(contactTick).toBeGreaterThanOrEqual(0);
    expect(bounces(events)).toHaveLength(1);
    expect(ram.player.bounceCount).toBe(1);
    expect(playerHit(events)).toBeUndefined();
    expect(ram.combat.fwdShield).toBe(FORWARD_SHIELD);
    expect(ram.combat.energy).toBe(PLAYER_BANK);
  });
});

describe("the station is the prime of every pair it is in (research Pitfall 3, owner decision 2026-11-20)", () => {
  const scene = LAVE;
  const { layout } = scene;
  // Wegolite's +z axis: Oolite's z is Wegolite's -z, so a body on this side of
  // the station comes before it in Oolite's z list once it is further than
  // r_station - r_body along it (`Entity.m:247`, `CollisionRegion.m:341-343`).
  const dir = vec(0, 0, 1);
  const stationHull = scene.hulls.get(layout.stationKey);
  const anacondaHull = scene.hulls.get("anaconda");
  if (stationHull === undefined || anacondaHull === undefined) {
    throw new Error("a hull is missing from the table");
  }
  // 7 m past the z-order threshold: the Anaconda is first in the z list.
  const distance =
    stationHull.collisionRadius - anacondaHull.collisionRadius + 7;
  const bodyPose = {
    position: along(scene, dir, distance),
    orientation: identity(),
  };

  it("at this pose the z order would make the Anaconda the prime, and the octree test is not symmetric", () => {
    const stationBody = {
      id: MAIN_STATION_ID,
      position: layout.station.position,
      radius: stationHull.collisionRadius,
    };
    const anaconda = {
      id: 1000 as EntityId,
      position: bodyPose.position,
      radius: anacondaHull.collisionRadius,
    };
    // The plain z order puts the Anaconda first ...
    expect(compareZOrder(anaconda, stationBody)).toBeLessThan(0);
    // ... and as the prime it touches the station here, where the station as
    // the prime does not: the onset moves with the prime.
    const station = stationPose(layout, 0);
    expect(
      doOctreesCollide(anacondaHull, bodyPose, stationHull, station),
    ).not.toBeNull();
    expect(
      doOctreesCollide(stationHull, station, anacondaHull, bodyPose),
    ).toBeNull();
  });

  /** The player far away, the station at the angle the poses above use. */
  function farPlayerAtAngleZero(): FlightState {
    const player = playerFar(scene, sideDirection(scene, 0), false);
    player.stationAngle = 0;
    return player;
  }

  it("the stage tests the pair with the station as the prime, so the Anaconda makes no contact here", () => {
    const world = createWorld(7);
    const anaconda = spawnShip(
      scene,
      world,
      bodyPose.position,
      vec(0, 0, 0),
      "anaconda",
      PYTHON_ENERGY,
    );
    const { records, stats } = resolveCollisions(
      world,
      farPlayerAtAngleZero(),
      createPlayerCombatState(),
      options(scene),
      layout,
    );
    // The pair is tested (the spheres overlap, the Anaconda is not exempt) ...
    expect(stats.narrowTests).toBeGreaterThanOrEqual(1);
    // ... and, the station being the prime, the octrees do not meet.
    expect(stats.contacts).toBe(0);
    expect(records).toEqual([]);
    expect(entityOf(world, anaconda).velocity).toEqual(vec(0, 0, 0));
  });

  it("closer in, where the station as the prime does touch, the same Anaconda is hit", () => {
    const stationPrimeReach = (() => {
      const station = stationPose(layout, 0);
      for (let d = distance; d > 0; d -= 0.1) {
        const touched = doOctreesCollide(stationHull, station, anacondaHull, {
          position: along(scene, dir, d),
          orientation: identity(),
        });
        if (touched !== null) return d;
      }
      throw new Error("the Anaconda never touches the station along +z");
    })();
    const world = createWorld(7);
    spawnShip(
      scene,
      world,
      along(scene, dir, stationPrimeReach - 0.2),
      scale(dir, -3),
      "anaconda",
      PYTHON_ENERGY,
    );
    const { stats } = resolveCollisions(
      world,
      farPlayerAtAngleZero(),
      createPlayerCombatState(),
      options(scene),
      layout,
    );
    expect(stats.contacts).toBe(1);
  });
});

describe.each(STATION_KINDS)(
  "%s: the player's ram at the hull side",
  (kind: StationKind) => {
    const scene = SCENES[kind];
    /** The closing speed that empties the forward shield and the bank. */
    const LETHAL = Math.sqrt(
      ((FORWARD_SHIELD + PLAYER_BANK) * 50_000_000) / KIND_MASS[kind],
    );

    it("the lethal speed is the formula's (6.10, 4.59 and 4.82 m/s at the three kinds)", () => {
      const expected = { coriolis: 6.1, dodecahedron: 4.59, icosahedron: 4.82 };
      expect(LETHAL).toBeCloseTo(expected[kind], 2);
    });

    it("survives at 0.95 x the lethal speed and dies at 1.05 x, the death naming this station", () => {
      const survivor = playerRam(scene, 0.95 * LETHAL);
      const survived = runRam(scene, survivor, options(scene), 3);
      expect(survived.contactTick).toBeGreaterThanOrEqual(0);
      expect(survivor.player.mode).toBe("inFlight");
      expect(
        survived.events.filter((event) => event.kind === "playerDestroyed"),
      ).toEqual([]);

      const victim = playerRam(scene, 1.05 * LETHAL);
      const died = runRam(scene, victim, options(scene));
      expect(died.contactTick).toBeGreaterThanOrEqual(0);
      expect(victim.player.mode).toBe("dead");
      const deaths = died.events.filter(
        (event) => event.kind === "playerDestroyed",
      );
      expect(deaths).toEqual([
        expect.objectContaining({
          cause: { damage: "scrape", culprit: scene.layout.stationKey },
        }),
      ]);
      expect(bounces(died.events)).toEqual([]);
    });

    it("a survivor's rebound is collideWithShip's, as the independent oracle computes it from the pre-contact state", () => {
      const speed = 3;
      const ram = playerRam(scene, speed);
      const { before, contactTick } = runRam(scene, ram, options(scene));
      expect(contactTick).toBeGreaterThanOrEqual(0);
      expect(ram.player.mode).toBe("inFlight");
      // The flight step moves the ship along its nose by `speed x DT` before the
      // stage runs; there is no drift or impulse yet.
      const forward = rotate(before.orientation, vec(0, 0, -1));
      const stageAt = add(before.position, scale(forward, before.speed * DT));
      // The player is ranked first (it is the nearest body to itself), so its
      // own call runs: the player is `self`, the station the other body. The
      // rebound is dv1 (the quirk real Oolite showed in plan 22.2-01).
      const expected = collideWithShipReference({
        dt: DT,
        self: {
          position: tuple(stageAt),
          velocity: floatTuple(scale(forward, before.speed)),
          mass: Math.fround(PLAYER_MASS_KG),
          energy: PLAYER_BANK,
          destroyable: true,
        },
        other: {
          position: tuple(scene.layout.station.position),
          velocity: [0, 0, 0],
          mass: Math.fround(KIND_MASS[kind]),
          energy: Math.fround(25000),
          destroyable: false,
          isSubentityOf: null,
        },
      });
      expect(expected.outcome).toBe("collided");
      // The player's drift was zero, so the drift is the change itself.
      expect(ram.player.drift.x).toBeCloseTo(expected.dv1[0], 9);
      expect(ram.player.drift.y).toBeCloseTo(expected.dv1[1], 9);
      expect(ram.player.drift.z).toBeCloseTo(expected.dv1[2], 9);
      expect(ram.player.position.x).toBeCloseTo(stageAt.x + expected.dp1[0], 9);
      expect(ram.player.position.y).toBeCloseTo(stageAt.y + expected.dp1[1], 9);
      expect(ram.player.position.z).toBeCloseTo(stageAt.z + expected.dp1[2], 9);
      // The rebound leaves the station and stays finite and bounded (T-22.2-15).
      expect(alongDir(ram.player.drift, ram.dir)).toBeGreaterThan(0);
      expect(length(ram.player.drift)).toBeLessThan(MAX_ENTITY_VELOCITY);
    });
  },
);

describe("the launch takes no damage (A3, Oolite's launching exemption)", () => {
  it.each(STATION_KINDS)(
    "%s: from the launch command until the ship is 2 km out there is no hit, no bounce and no death",
    (kind) => {
      const scene = SCENES[kind];
      const player = initFlightState(scene.layout);
      const combat = createPlayerCombatState();
      const world = createWorld(7);
      const events: SimEvent[] = [];
      const fullThrottle = { ...ZERO_INTENT, speed: 1 };
      let sawLaunchComplete = false;
      let reached = false;
      for (let tick = 0; tick < 12_000 && !reached; tick += 1) {
        const made = stepSim(
          player,
          world,
          scene.layout,
          config,
          fullThrottle,
          tick === 0 ? [{ kind: "launch" }] : [],
          DT,
          options(scene),
          combat,
        );
        events.push(...made);
        sawLaunchComplete ||= made.some(
          (event) => event.kind === "launchComplete",
        );
        reached =
          length(sub(player.position, scene.layout.station.position)) > 2000;
      }
      expect(sawLaunchComplete).toBe(true);
      expect(reached).toBe(true);
      expect(player.mode).toBe("inFlight");
      expect(hits(events).filter((hit) => hit.target === PLAYER_ID)).toEqual(
        [],
      );
      expect(bounces(events)).toEqual([]);
      expect(combat.fwdShield).toBe(FORWARD_SHIELD);
      expect(combat.energy).toBe(PLAYER_BANK);
    },
  );
});
