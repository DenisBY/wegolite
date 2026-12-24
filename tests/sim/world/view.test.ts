// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The read side of the AI seam (FOUND-13, D-06, D-07; plan 08-07). Expected
 * values come from the layout, the player pose and the rules of the plan, never
 * from running the implementation.
 */

import fc from "fast-check";
import * as THREE from "three";
import { describe, expect, it } from "vitest";

import { createFlightScriptAi } from "../../../src/sim/ai/pilots/flight-script.js";
import {
  addDefenseTarget,
  setCargoDemand,
  setCommsPersonality,
  setCommsRole,
  setLaunchEndTick,
  setPlayerRole,
  writeConstructorState,
} from "../../../src/sim/ai/priority/state.js";
import { createPriorityAi } from "../../../src/sim/ai/priority.js";
import { TICKS_PER_SECOND } from "../../../src/sim/ai/time.js";
import type { AiComponent, AiModule } from "../../../src/sim/ai/types.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import { axisAngle, identity, length, vec } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import {
  DEFAULT_LASER_MOUNTS,
  LASER_KEYS,
  NO_LASER,
} from "../../../src/sim/combat/mounts.js";
import type { Facing } from "../../../src/sim/combat/mounts.js";
import type { NpcStepFacts } from "../../../src/sim/npc/stats.js";
import { ACCURACY_UNRESOLVED } from "../../../src/sim/npc/state.js";
import { npcStepFactsFor } from "../../../src/sim/sim.js";
import { DT } from "../../../src/sim/step.js";
import {
  ESCAPE_CAPSULE_KEY,
  spawnCapsule,
} from "../../../src/sim/world/capsule.js";
import type { CapsuleModel } from "../../../src/sim/world/capsule.js";
import { createShipControl } from "../../../src/sim/world/control-impl.js";
import type { SpawnInit } from "../../../src/sim/world/entity.js";
import {
  MAIN_STATION_ID,
  NO_ENTITY,
  PLANET_ID,
  PLAYER_ID,
  SHARED_PARAM_KEYS,
  STATION_GROUP_ID,
  STATION_NAV_BUOY_ID,
  SUN_ID,
  WITCHPOINT_BUOY_ID,
} from "../../../src/sim/world/ids.js";
import type { BehaviourId, EntityId } from "../../../src/sim/world/ids.js";
import type { SystemLayout } from "../../../src/sim/world/layout.js";
import type {
  CargoSpaceView,
  ShipView,
  WorldView,
} from "../../../src/sim/world/view.js";
import { retireShip } from "../../../src/sim/world/retire.js";
import {
  staticAccuracy,
  stationAccuracy,
} from "../../../src/sim/world/threat.js";
import { serializeWorldSection } from "../../../src/sim/world/serialize.js";
import { stepBuoyDrift } from "../../../src/sim/world/drift.js";
import { stepWorld } from "../../../src/sim/world/step.js";
import {
  createWorldView,
  locationFromLayout,
} from "../../../src/sim/world/view-impl.js";
import {
  LANE_WIDTH,
  locationByCode,
  randomSpatial,
} from "../../../src/sim/world/placement.js";
import type { LocationCode } from "../../../src/sim/world/placement.js";
import { createRngState } from "../../../src/sim/rng.js";
import {
  commitWorld,
  createWorld,
  killEntity,
  spawnEntity,
} from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { rowSystemFacts } from "../../helpers/ai-facts.js";
import { laveFixture } from "../../helpers/lave.js";
import {
  launchAndStep,
  missileWarheads,
  missileWorld,
} from "../../helpers/missile-scenario.js";

const { layout } = laveFixture();

/** The exhaustive member set of WorldView: adding or removing one fails typecheck. */
const VIEW_MEMBERS: Record<keyof WorldView, true> = {
  tick: true,
  commsClockStart: true,
  playerId: true,
  isValid: true,
  body: true,
  ship: true,
  scan: true,
  mainStation: true,
  mainPlanet: true,
  sun: true,
  playerStanding: true,
  markedForFines: true,
  groupLeader: true,
  groupRecordLeader: true,
  scanner: true,
  playerIdentTarget: true,
  stationTarget: true,
  shipStatus: true,
  systemInfo: true,
  systemsInRange: true,
  distanceToSystem: true,
  routeTo: true,
  stationAllegiance: true,
  equipment: true,
  fuel: true,
  damageAssessment: true,
  distanceTravelled: true,
  warhead: true,
  locationFromCode: true,
  heatInsulation: true,
  randomSpatial: true,
  hyperspaceMotor: true,
  wormhole: true,
  cargoSpace: true,
  holdComposition: true,
  marketCommodity: true,
  systems: true,
  shipInRoleCategory: true,
  roleInCategory: true,
  safeCourse: true,
  courseHazard: true,
  hasHostileTarget: true,
  alertCondition: true,
  playerScore: true,
  threatAssessment: true,
  targetWeaponRange: true,
  isFleeing: true,
  defenseTargets: true,
  maxEscorts: true,
  groupAddedAsGroup: true,
  groupMembers: true,
  escortsOf: true,
  sharedParam: true,
  playerRoleWeights: true,
};

/**
 * The exhaustive member set of ShipView (Phase 21 added the roster reads);
 * `commodity` is there only for a pod or plate with contents,
 * `escapeCapsule` only for a live escape capsule (plan 32-06) and `hulk` only
 * for an abandoned hulk (plan 32-10).
 */
const SHIP_MEMBERS: Record<
  Exclude<keyof ShipView, "commodity" | "escapeCapsule" | "hulk">,
  true
> = {
  id: true,
  kind: true,
  scanClass: true,
  position: true,
  orientation: true,
  speed: true,
  totalSpeed: true,
  velocity: true,
  radius: true,
  behaviour: true,
  targetId: true,
  destination: true,
  desiredRange: true,
  desiredSpeed: true,
  bounty: true,
  role: true,
  groupId: true,
  energy: true,
  maxEnergy: true,
  cargo: true,
  accuracy: true,
  escortSlot: true,
  ownerId: true,
  maxSpeed: true,
};

/** The compiled capsule's facts (`tests/contract/capsule-model.test.ts` pins them). */
const CAPSULE_MODEL: CapsuleModel = {
  key: ESCAPE_CAPSULE_KEY,
  mass: 618.8812255859375,
  radius: 5.892836570739746,
  maxEnergy: 25,
  energyRechargeRate: 2,
  heatInsulation: 1,
  scanClass: "CLASS_CARGO",
  thrust: 5,
  maxSpeed: 50,
};

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

/** Strip `readonly` so a test can try to corrupt a returned object. */
function mutable<T>(value: T): Mutable<T> {
  return value;
}

function inFlight(overrides: Partial<FlightState> = {}): FlightState {
  const state = initFlightState(layout);
  state.mode = "inFlight";
  state.tick = 42;
  state.position = vec(1000, 2000, -3000);
  state.speed = 123;
  return { ...state, ...overrides };
}

function shipInit(overrides: Partial<SpawnInit> = {}): SpawnInit {
  return {
    kind: "ship",
    specKey: "test-ship",
    scanClass: "CLASS_NEUTRAL",
    position: vec(1100, 2000, -3000),
    orientation: identity(),
    radius: 50,
    speed: 7,
    ai: { aiKey: "test-pilot", params: {}, wakeTick: 0, nextThinkTick: 0 },
    ...overrides,
  };
}

function spawnOk(world: World, overrides: Partial<SpawnInit> = {}) {
  const result = spawnEntity(world, shipInit(overrides), 0);
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  const entity = result.entity;
  return entity;
}

function distanceSquared(a: Vec3, b: Vec3): number {
  return (
    (a.x - b.x) * (a.x - b.x) +
    (a.y - b.y) * (a.y - b.y) +
    (a.z - b.z) * (a.z - b.z)
  );
}

describe("the seam end to end (tracer)", () => {
  it("body(1..5) reports the layout bodies and body(100) the player pose", () => {
    const world = createWorld(7);
    const player = inFlight();
    const view = createWorldView(world, player, layout);

    expect(view.tick).toBe(42);
    expect(view.playerId).toBe(PLAYER_ID);
    expect(view.body(PLANET_ID)?.position).toEqual(layout.planet.position);
    expect(view.body(SUN_ID)?.position).toEqual(layout.sun.position);
    expect(view.body(MAIN_STATION_ID)?.position).toEqual(
      layout.station.position,
    );
    expect(view.body(WITCHPOINT_BUOY_ID)?.position).toEqual(
      layout.witchpoint.position,
    );
    expect(view.body(STATION_NAV_BUOY_ID)?.position).toEqual(
      layout.navBuoy.position,
    );

    const self = view.body(PLAYER_ID);
    expect(self?.kind).toBe("player");
    expect(self?.scanClass).toBe("CLASS_PLAYER");
    expect(self?.position).toEqual(player.position);
    expect(self?.orientation).toEqual(player.orientation);
    expect(self?.speed).toBe(123);
    expect(view.mainStation()).toBe(MAIN_STATION_ID);
    // The station aims at nothing until plan 25-12 gives its record a target.
    expect(view.stationTarget()).toBe(NO_ENTITY);
    expect(view.mainPlanet()).toBe(PLANET_ID);
    expect(view.sun()).toBe(SUN_ID);
  });

  it("scan from an entity returns the nearer entity before farther bodies", () => {
    const world = createWorld(7);
    const a = spawnOk(world, { position: vec(5000, 0, 0) });
    const b = spawnOk(world, { position: vec(5100, 0, 0) });
    const view = createWorldView(world, inFlight(), layout);

    // The player at (1000, 2000, -3000) is farther from A than B is.
    const hits = view.scan(a.id, 1e13);
    expect(hits[0]).toBe(b.id);
    expect(hits).not.toContain(a.id);
    expect(hits).toContain(PLAYER_ID);
    expect(hits).toContain(PLANET_ID);
  });

  it("an actor's ShipControl write is visible through ship(actor)", () => {
    const world = createWorld(7);
    const a = spawnOk(world);
    const view = createWorldView(world, inFlight(), layout);

    expect(view.ship(a.id)?.desiredSpeed).toBe(7);
    createShipControl(world, a.id, 42).setDesiredSpeed(a.id, 55);
    expect(view.ship(a.id)?.desiredSpeed).toBe(55);
  });
});

describe("the view's member set", () => {
  it("equals the pinned VIEW_MEMBERS exactly (Pitfall 19)", () => {
    const view = createWorldView(createWorld(1), inFlight(), layout);
    expect(Object.keys(view).sort()).toEqual(Object.keys(VIEW_MEMBERS).sort());
  });

  it.each([0, 42, 1_000_000])(
    "starts the comms clock 60 s ahead at tick %i, the longest comms window (G-25-2)",
    (tick) => {
      // Oolite's priority 4 window is 60 s (`oolite-priorityai.js:362`); a
      // production view reads the AI comms clock 60 s past its own tick 0.
      const view = createWorldView(createWorld(1), inFlight({ tick }), layout);
      expect(view.commsClockStart).toBe(60 * TICKS_PER_SECOND);
    },
  );

  it("gives a ship view exactly the pinned SHIP_MEMBERS", () => {
    const world = createWorld(1);
    const a = spawnOk(world);
    const view = createWorldView(world, inFlight(), layout);
    expect(Object.keys(view.ship(a.id) ?? {}).sort()).toEqual(
      Object.keys(SHIP_MEMBERS).sort(),
    );
  });

  it.each([
    { name: "a pod", podCommodity: "food", podAmount: 2, commodity: "food" },
    { name: "an empty pod", podCommodity: "", podAmount: 0 },
  ])(
    "gives the body and the ship view of $name its commodity: $commodity",
    ({ podCommodity, podAmount, commodity }) => {
      const world = createWorld(1);
      const pod = spawnOk(world, {
        kind: "cargo",
        scanClass: "CLASS_CARGO",
        podCommodity,
        podAmount,
      });
      const view = createWorldView(world, inFlight(), layout);

      expect(view.body(pod.id)?.commodity).toBe(commodity);
      expect(view.ship(pod.id)?.commodity).toBe(commodity);
    },
  );

  it("gives the body and the ship view of a live escape capsule the escapeCapsule fact (plan 32-06)", () => {
    // Arrange: Oolite's `primaryRole == "escape-capsule"` test
    // (`oolite-shuttleAI.js:37`); `spawnCapsule` writes the key as the role.
    const world = createWorld(1);
    const capsule = spawnCapsule(world, CAPSULE_MODEL, {
      position: vec(1200, 2000, -3000),
      orientation: identity(),
      velocity: vec(0, 0, 0),
      tick: 0,
      crew: {
        seed: [1, 2, 3, 4, 5, 6],
        originSystem: 7,
        legalStatus: 0,
        insuranceCredits: 0,
      },
      ownerId: NO_ENTITY,
      temperature: 60,
      ai: null,
    });
    const view = createWorldView(world, inFlight(), layout);

    // Assert
    expect(capsule).not.toBe(NO_ENTITY);
    expect(view.body(capsule)?.escapeCapsule).toBe(true);
    expect(view.ship(capsule)?.escapeCapsule).toBe(true);
  });

  it.each<[name: string, init: Partial<SpawnInit>]>([
    [
      "a cargo pod",
      {
        kind: "cargo",
        scanClass: "CLASS_CARGO",
        podCommodity: "food",
        podAmount: 1,
      },
    ],
    ["another ship", {}],
    // An abandoned hull keeps its record; here even the capsule's own record
    // does not make a hulk a capsule.
    ["a hulk", { specKey: ESCAPE_CAPSULE_KEY, hulk: true, ai: null }],
  ])("gives %s no escapeCapsule fact", (_name, init) => {
    // Arrange
    const world = createWorld(1);
    const other = spawnOk(world, init);
    const view = createWorldView(world, inFlight(), layout);

    // Assert: the member is absent, not false
    expect(view.body(other.id)).toBeDefined();
    expect(view.body(other.id)).not.toHaveProperty("escapeCapsule");
    expect(view.ship(other.id)).not.toHaveProperty("escapeCapsule");
  });
});

describe("isValid, body and ship across id classes", () => {
  it("is undefined and invalid for reserved, missing, killed and malformed ids", () => {
    const world = createWorld(1);
    const live = spawnOk(world);
    const killed = spawnOk(world);
    killEntity(world, killed.id);
    const view = createWorldView(world, inFlight(), layout);

    const absent: EntityId[] = [
      6,
      50,
      99,
      NO_ENTITY,
      99999,
      -1,
      1.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      killed.id,
    ];
    for (const id of absent) {
      expect(view.isValid(id), `isValid(${String(id)})`).toBe(false);
      expect(view.body(id), `body(${String(id)})`).toBeUndefined();
      expect(view.ship(id), `ship(${String(id)})`).toBeUndefined();
    }
    // A committed removal behaves the same as an uncommitted kill.
    commitWorld(world);
    expect(view.isValid(killed.id)).toBe(false);

    for (const id of [1, 2, 3, 4, 5, PLAYER_ID, live.id]) {
      expect(view.isValid(id), `isValid(${String(id)})`).toBe(true);
      expect(view.body(id)?.id).toBe(id);
    }
  });

  it("ship() answers for live dynamic entities only", () => {
    const world = createWorld(1);
    const a = spawnOk(world, {
      kind: "cargo",
      scanClass: "CLASS_CARGO",
      position: vec(10, 20, 30),
      speed: 3,
      maxEnergy: 85,
    });
    const view = createWorldView(world, inFlight(), layout);

    expect(view.ship(a.id)).toEqual({
      id: a.id,
      kind: "cargo",
      scanClass: "CLASS_CARGO",
      position: vec(10, 20, 30),
      orientation: identity(),
      speed: 3,
      totalSpeed: 3,
      velocity: vec(0, 0, -3),
      radius: 50,
      behaviour: "IDLE",
      targetId: NO_ENTITY,
      destination: vec(10, 20, 30),
      desiredRange: 0,
      desiredSpeed: 3,
      bounty: 0,
      role: "",
      groupId: NO_ENTITY,
      energy: 85,
      maxEnergy: 85,
      cargo: 0,
      accuracy: ACCURACY_UNRESOLVED,
      escortSlot: 0,
      ownerId: NO_ENTITY,
      // Oolite's default `max_flight_speed` (`ShipEntity.m:263-270`): no flight facts.
      maxSpeed: 160,
    });
    for (const id of [1, 2, 3, 4, 5, PLAYER_ID]) {
      expect(view.ship(id)).toBeUndefined();
    }
  });

  it("body(dynamic) carries the stored kind, scan class, pose and speed", () => {
    const world = createWorld(1);
    const a = spawnOk(world, {
      kind: "missile",
      scanClass: "CLASS_MISSILE",
      position: vec(1, 2, 3),
      speed: 9,
    });
    const view = createWorldView(world, inFlight(), layout);
    expect(view.body(a.id)).toEqual({
      id: a.id,
      kind: "missile",
      scanClass: "CLASS_MISSILE",
      position: vec(1, 2, 3),
      orientation: identity(),
      speed: 9,
      totalSpeed: 9,
      velocity: vec(0, 0, -9),
      radius: 50,
    });
  });
});

describe("returned objects are copies (T-08-13)", () => {
  it("mutating a returned vector or quaternion changes nothing", () => {
    const world = createWorld(1);
    const a = spawnOk(world);
    const player = inFlight();
    const view = createWorldView(world, player, layout);

    const layoutBefore = structuredClone(layout);
    const playerBefore = structuredClone(player);
    const entityBefore = structuredClone(a);

    const planet = view.body(PLANET_ID);
    const station = view.body(MAIN_STATION_ID);
    const self = view.body(PLAYER_ID);
    const ship = view.ship(a.id);
    const body = view.body(a.id);
    if (
      planet === undefined ||
      station === undefined ||
      self === undefined ||
      ship === undefined ||
      body === undefined
    ) {
      throw new Error("expected bodies");
    }

    mutable(planet.position).x = 9e9;
    mutable(station.orientation).w = 9;
    mutable(self.position).y = 9e9;
    mutable(self.orientation).x = 9;
    mutable(ship.position).z = 9e9;
    mutable(ship.orientation).y = 9;
    mutable(ship.destination).x = 9e9;
    mutable(body.position).x = 9e9;
    mutable(body.orientation).z = 9;

    expect(layout).toEqual(layoutBefore);
    expect(player).toEqual(playerBefore);
    expect(a).toEqual(entityBefore);
    expect(view.body(PLANET_ID)?.position).toEqual(layout.planet.position);
    expect(view.ship(a.id)?.destination).toEqual(a.nav.destination);
  });

  it("two calls never return the same object", () => {
    const world = createWorld(1);
    const a = spawnOk(world);
    const view = createWorldView(world, inFlight(), layout);
    for (const id of [PLANET_ID, MAIN_STATION_ID, PLAYER_ID, a.id]) {
      const first = view.body(id);
      const second = view.body(id);
      expect(first).not.toBe(second);
      expect(first?.position).not.toBe(second?.position);
      expect(first?.orientation).not.toBe(second?.orientation);
    }
    expect(view.ship(a.id)?.destination).not.toBe(view.ship(a.id)?.destination);
  });

  it("pushing onto or sorting a returned scan array does not change the next scan", () => {
    const world = createWorld(1);
    const a = spawnOk(world, { position: vec(5000, 0, 0) });
    spawnOk(world, { position: vec(5100, 0, 0) });
    const view = createWorldView(world, inFlight(), layout);

    const first = view.scan(a.id, 1e13);
    const snapshot = [...first];
    const hits = first as EntityId[];
    hits.push(99999);
    hits.sort((x, y) => y - x);
    hits.length = 0;

    expect(view.scan(a.id, 1e13)).toEqual(snapshot);
  });
});

describe("BodyView.totalSpeed is the magnitude of the total velocity", () => {
  it("a drifting pod moves at its drift, though its flight speed is 0", () => {
    const world = createWorld(1);
    const pod = spawnOk(world, {
      kind: "cargo",
      scanClass: "CLASS_CARGO",
      speed: 0,
      velocity: vec(3, 4, 0),
    });
    const view = createWorldView(world, inFlight(), layout);

    expect(view.body(pod.id)).toMatchObject({ speed: 0, totalSpeed: 5 });
    expect(view.ship(pod.id)).toMatchObject({ speed: 0, totalSpeed: 5 });
  });

  it.each([
    { velocity: vec(0, 0, 0), totalSpeed: 120 },
    { velocity: vec(0, 50, 0), totalSpeed: 130 },
  ])(
    "a ship at 120 m/s with drift $velocity.y moves at $totalSpeed",
    ({ velocity, totalSpeed }) => {
      const world = createWorld(1);
      const ship = spawnOk(world, { speed: 120, velocity });
      const view = createWorldView(world, inFlight(), layout);

      expect(view.body(ship.id)?.totalSpeed).toBe(totalSpeed);
      expect(view.ship(ship.id)?.totalSpeed).toBe(totalSpeed);
    },
  );

  it("the player's drift counts", () => {
    const player = { ...inFlight(), speed: 0, drift: vec(6, 8, 0) };
    const view = createWorldView(createWorld(1), player, layout);

    expect(view.body(PLAYER_ID)?.totalSpeed).toBe(10);
  });

  it.each([
    MAIN_STATION_ID,
    PLANET_ID,
    SUN_ID,
    STATION_NAV_BUOY_ID,
    WITCHPOINT_BUOY_ID,
  ])("the static body %i is at rest", (id) => {
    const view = createWorldView(createWorld(1), inFlight(), layout);

    expect(view.body(id)?.totalSpeed).toBe(0);
  });

  it("a component that is not finite counts as 0", () => {
    const world = createWorld(1);
    const ship = spawnOk(world, { speed: 0 });
    ship.velocity = vec(NaN, 4, Infinity);
    const view = createWorldView(world, inFlight(), layout);

    expect(view.body(ship.id)?.totalSpeed).toBe(4);
  });
});

describe("BodyView.velocity is the total velocity (Oolite's [entity velocity])", () => {
  /** Nose along -X: a quarter turn to the left. */
  const LEFT = axisAngle(0, 1, 0, Math.PI / 2);

  it("a ship moves at its drift plus its nose direction times its speed", () => {
    const world = createWorld(1);
    const ship = spawnOk(world, {
      orientation: LEFT,
      speed: 120,
      velocity: vec(5, 50, -7),
    });
    const view = createWorldView(world, inFlight(), layout);

    const velocity = view.body(ship.id)?.velocity;
    expect(velocity?.x).toBeCloseTo(-115, 10);
    expect(velocity?.y).toBeCloseTo(50, 10);
    expect(velocity?.z).toBeCloseTo(-7, 10);
    expect(view.ship(ship.id)?.velocity).toEqual(velocity);
  });

  it("has the length totalSpeed for the player, a ship, a pod and the station", () => {
    const world = createWorld(1);
    const ship = spawnOk(world, {
      orientation: axisAngle(0.6, 0, 0.8, 1.1),
      speed: 120.3,
      velocity: vec(3.1, -50.7, 8.9),
    });
    const pod = spawnOk(world, {
      kind: "cargo",
      scanClass: "CLASS_CARGO",
      speed: 0,
      velocity: vec(1.3, 4.7, -2.9),
    });
    const player = inFlight({ orientation: LEFT, drift: vec(6.1, 8.3, 0.7) });
    const view = createWorldView(world, player, layout);

    for (const id of [PLAYER_ID, ship.id, pod.id, MAIN_STATION_ID]) {
      const body = view.body(id);
      if (body === undefined) throw new Error(`no body ${String(id)}`);
      expect(length(body.velocity), `body(${String(id)})`).toBe(
        body.totalSpeed,
      );
    }
    expect(view.body(pod.id)?.velocity).toEqual(vec(1.3, 4.7, -2.9));
    expect(view.body(PLAYER_ID)?.velocity.x).toBeCloseTo(6.1 - 123, 10);
  });

  it.each([
    MAIN_STATION_ID,
    PLANET_ID,
    SUN_ID,
    STATION_NAV_BUOY_ID,
    WITCHPOINT_BUOY_ID,
  ])("the static body %i at rest has the zero vector", (id) => {
    const view = createWorldView(createWorld(1), inFlight(), layout);

    expect(view.body(id)?.velocity).toEqual(vec(0, 0, 0));
  });

  it.each([
    [STATION_NAV_BUOY_ID, "navBuoy"],
    [WITCHPOINT_BUOY_ID, "witchpoint"],
  ] as const)(
    "a pushed buoy %i has its true velocity, while its totalSpeed stays 0",
    (id, key) => {
      const world = createWorld(1);
      world.buoys[key].velocity = vec(0, 30, 40);
      const view = createWorldView(world, inFlight(), layout);
      const start = view.body(id);

      expect(start?.velocity).toEqual(vec(0, 30, 40));
      expect(start?.totalSpeed).toBe(0);

      stepBuoyDrift(world, DT);

      const moved = view.body(id);
      if (start === undefined || moved === undefined) {
        throw new Error("no buoy");
      }
      const { velocity, position } = moved;
      expect(length(velocity)).toBeGreaterThan(0);
      expect(position.y - start.position.y).toBeCloseTo(velocity.y * DT, 6);
      expect(position.z - start.position.z).toBeCloseTo(velocity.z * DT, 6);
      expect(moved.totalSpeed).toBe(0);
    },
  );

  it("is a copy: changing it changes neither the world nor the next answer", () => {
    const world = createWorld(1);
    const pod = spawnOk(world, {
      kind: "cargo",
      scanClass: "CLASS_CARGO",
      speed: 0,
      velocity: vec(3, 4, 0),
    });
    world.buoys.navBuoy.velocity = vec(0, 30, 40);
    const player = inFlight({ speed: 0, drift: vec(6, 8, 0) });
    const view = createWorldView(world, player, layout);
    const bodies = [
      view.body(pod.id),
      view.ship(pod.id),
      view.body(PLAYER_ID),
      view.body(STATION_NAV_BUOY_ID),
      view.body(MAIN_STATION_ID),
    ];

    for (const body of bodies) {
      if (body === undefined) throw new Error("expected bodies");
      mutable(body.velocity).x = 9e9;
    }

    expect(pod.velocity).toEqual(vec(3, 4, 0));
    expect(world.buoys.navBuoy.velocity).toEqual(vec(0, 30, 40));
    expect(player.drift).toEqual(vec(6, 8, 0));
    expect(view.body(PLAYER_ID)?.velocity).toEqual(vec(6, 8, 0));
    expect(view.body(MAIN_STATION_ID)?.velocity).toEqual(vec(0, 0, 0));
  });
});

describe("WorldView.warhead (Phase 35, plan 35-04)", () => {
  /** A launched missile of the type `missileKey` and the ship it flies at. */
  function launched(missileKey: "EQ_MISSILE" | "EQ_HARDENED_MISSILE") {
    const scene = missileWorld();
    const target = spawnOk(scene.world, {
      position: vec(
        scene.player.position.x,
        scene.player.position.y,
        scene.player.position.z - 3000,
      ),
    });
    const { missile } = launchAndStep(scene, {
      launcherId: PLAYER_ID,
      targetId: target.id,
      missileKey,
    });
    return { scene, target, missile };
  }

  function viewWith(
    scene: ReturnType<typeof missileWorld>,
    facts?: NpcStepFacts,
  ): WorldView {
    return createWorldView(
      scene.world,
      scene.player,
      layout,
      0,
      undefined,
      facts,
    );
  }

  it.each(["EQ_MISSILE", "EQ_HARDENED_MISSILE"] as const)(
    "gives the range and the proximity of a live %s",
    (missileKey) => {
      const { scene, missile } = launched(missileKey);
      const warhead = viewWith(scene, { warheads: missileWarheads() }).warhead(
        missile.id,
      );

      expect(warhead?.range).toBe(30_000);
      expect(warhead?.proximity).toBe(25);
    },
  );

  it("gives nothing for a ship, the player, a static or an id that is gone", () => {
    const { scene, target, missile } = launched("EQ_MISSILE");
    const view = viewWith(scene, { warheads: missileWarheads() });

    for (const id of [target.id, PLAYER_ID, MAIN_STATION_ID, NO_ENTITY, 9999]) {
      expect(view.warhead(id), `warhead(${String(id)})`).toBeUndefined();
    }
    killEntity(scene.world, missile.id);
    expect(view.warhead(missile.id)).toBeUndefined();
  });

  it("gives nothing without the warhead table", () => {
    const { scene, missile } = launched("EQ_MISSILE");

    expect(viewWith(scene).warhead(missile.id)).toBeUndefined();
    expect(viewWith(scene, {}).warhead(missile.id)).toBeUndefined();
  });
});

describe("BodyView.radius is the collision radius of every body kind", () => {
  it("a dynamic ship reports its entity radius through body() and ship()", () => {
    const world = createWorld(1);
    const a = spawnOk(world, { radius: 77.5 });
    const b = spawnOk(world, { kind: "cargo", radius: 3 });
    const view = createWorldView(world, inFlight(), layout);

    expect(a.radius).toBe(77.5);
    expect(view.body(a.id)?.radius).toBe(a.radius);
    expect(view.ship(a.id)?.radius).toBe(a.radius);
    expect(view.body(b.id)?.radius).toBe(b.radius);
    expect(view.ship(b.id)?.radius).toBe(3);
  });

  it("each static reports the radius of its layout body", () => {
    const view = createWorldView(createWorld(1), inFlight(), layout);
    const expected: [EntityId, number][] = [
      [MAIN_STATION_ID, layout.station.radius],
      [PLANET_ID, layout.planet.radius],
      [SUN_ID, layout.sun.radius],
      [STATION_NAV_BUOY_ID, layout.navBuoy.radius],
      [WITCHPOINT_BUOY_ID, layout.witchpoint.radius],
    ];
    for (const [id, radius] of expected) {
      expect(view.body(id)?.radius, `body(${String(id)})`).toBe(radius);
      expect(view.ship(id)).toBeUndefined();
    }
  });

  it("a static follows the layout of the view that reads it", () => {
    const moved: SystemLayout = {
      ...layout,
      station: { ...layout.station, radius: 1234 },
    };
    const world = createWorld(1);
    const player = inFlight();
    expect(
      createWorldView(world, player, moved).body(MAIN_STATION_ID)?.radius,
    ).toBe(1234);
    expect(
      createWorldView(world, player, layout).body(MAIN_STATION_ID)?.radius,
    ).toBe(layout.station.radius);
  });

  it("the player reports the playerRadius argument, and 0 when it is absent", () => {
    const world = createWorld(1);
    const player = inFlight();
    expect(
      createWorldView(world, player, layout, 42.25).body(PLAYER_ID)?.radius,
    ).toBe(42.25);
    expect(createWorldView(world, player, layout).body(PLAYER_ID)?.radius).toBe(
      0,
    );
  });

  it("writing to a returned radius changes no world, layout, player or later result", () => {
    const world = createWorld(1);
    const a = spawnOk(world, { radius: 50 });
    const player = inFlight();
    const view = createWorldView(world, player, layout, 30);

    const layoutBefore = structuredClone(layout);
    const playerBefore = structuredClone(player);
    const entityBefore = structuredClone(a);

    const ids = [a.id, PLAYER_ID, MAIN_STATION_ID, PLANET_ID, SUN_ID];
    for (const id of ids) {
      const body = view.body(id);
      if (body === undefined) throw new Error(`expected body ${String(id)}`);
      mutable(body).radius = 9e9;
    }
    const ship = view.ship(a.id);
    if (ship === undefined) throw new Error("expected ship");
    mutable(ship).radius = 9e9;

    expect(layout).toEqual(layoutBefore);
    expect(player).toEqual(playerBefore);
    expect(a).toEqual(entityBefore);
    expect(view.body(a.id)?.radius).toBe(50);
    expect(view.ship(a.id)?.radius).toBe(50);
    expect(view.body(PLAYER_ID)?.radius).toBe(30);
    expect(view.body(MAIN_STATION_ID)?.radius).toBe(layout.station.radius);
    expect(view.body(PLANET_ID)?.radius).toBe(layout.planet.radius);
    expect(view.body(SUN_ID)?.radius).toBe(layout.sun.radius);
  });
});

describe("static entities resolve through the layout (D-06, D-07)", () => {
  it("reports each static's id, kind, scan class and identity orientation", () => {
    const view = createWorldView(createWorld(1), inFlight(), layout);
    const expected: [EntityId, string, string][] = [
      [PLANET_ID, "planet", "CLASS_NO_DRAW"],
      [SUN_ID, "sun", "CLASS_NO_DRAW"],
      [MAIN_STATION_ID, "station", "CLASS_STATION"],
      [WITCHPOINT_BUOY_ID, "buoy", "CLASS_BUOY"],
      [STATION_NAV_BUOY_ID, "buoy", "CLASS_BUOY"],
    ];
    for (const [id, kind, scanClass] of expected) {
      const body = view.body(id);
      expect(body?.id).toBe(id);
      expect(body?.kind).toBe(kind);
      expect(body?.scanClass).toBe(scanClass);
      expect(body?.speed).toBe(0);
      if (id !== MAIN_STATION_ID) {
        expect(body?.orientation).toEqual(identity());
      }
    }
    expect(view.body(WITCHPOINT_BUOY_ID)?.position).toEqual(
      layout.witchpoint.position,
    );
    expect(view.body(STATION_NAV_BUOY_ID)?.position).toEqual(
      layout.navBuoy.position,
    );
  });

  it("a second layout passed to a new view moves the buoys; world.statics is untouched", () => {
    const world = createWorld(1);
    const staticsBefore = structuredClone(world.statics);
    const moved: SystemLayout = {
      ...layout,
      witchpoint: { ...layout.witchpoint, position: vec(5, 6, 7) },
      navBuoy: { ...layout.navBuoy, position: vec(8, 9, 10) },
    };
    const player = inFlight();
    const original = createWorldView(world, player, layout);
    const shifted = createWorldView(world, player, moved);

    expect(shifted.body(WITCHPOINT_BUOY_ID)?.position).toEqual(vec(5, 6, 7));
    expect(shifted.body(STATION_NAV_BUOY_ID)?.position).toEqual(vec(8, 9, 10));
    expect(original.body(WITCHPOINT_BUOY_ID)?.position).toEqual(
      layout.witchpoint.position,
    );
    expect(world.statics).toEqual(staticsBefore);
    expect(Object.isFrozen(world.statics)).toBe(true);
  });
});

describe("the station's roll equals the renderer's composition (review 10b4108 L184)", () => {
  const base = layout.stationBaseQuat;

  it("at stationAngle 0 the orientation is the base orientation", () => {
    const view = createWorldView(
      createWorld(1),
      inFlight({ stationAngle: 0 }),
      layout,
    );
    const q = view.body(MAIN_STATION_ID)?.orientation;
    // Numeric, not toEqual: the product may print +0 where the base holds -0.
    expect(q).toBeDefined();
    if (q === undefined) return;
    expect(Math.abs(q.w - base.w)).toBeLessThan(1e-12);
    expect(Math.abs(q.x - base.x)).toBeLessThan(1e-12);
    expect(Math.abs(q.y - base.y)).toBeLessThan(1e-12);
    expect(Math.abs(q.z - base.z)).toBeLessThan(1e-12);
  });

  it("changes with stationAngle", () => {
    const world = createWorld(1);
    const at = (angle: number) =>
      createWorldView(world, inFlight({ stationAngle: angle }), layout).body(
        MAIN_STATION_ID,
      )?.orientation;
    expect(at(0)).not.toEqual(at(0.5));
  });

  it.each([0, 0.5, Math.PI, -1.2])(
    "matches an independent three.js base-then-roll at angle %f within 1e-12",
    (angle) => {
      const view = createWorldView(
        createWorld(1),
        inFlight({ stationAngle: angle }),
        layout,
      );
      const actual = view.body(MAIN_STATION_ID)?.orientation;
      const expected = new THREE.Quaternion(base.x, base.y, base.z, base.w)
        .multiply(
          new THREE.Quaternion().setFromAxisAngle(
            new THREE.Vector3(0, 0, 1),
            angle,
          ),
        )
        .normalize();
      expect(actual).toBeDefined();
      if (actual === undefined) return;
      expect(Math.abs(actual.w - expected.w)).toBeLessThan(1e-12);
      expect(Math.abs(actual.x - expected.x)).toBeLessThan(1e-12);
      expect(Math.abs(actual.y - expected.y)).toBeLessThan(1e-12);
      expect(Math.abs(actual.z - expected.z)).toBeLessThan(1e-12);
    },
  );
});

describe("scan ordering and bounds (FOUND-12/13 edge)", () => {
  // A player far from the entities, so the small ranges below see only them.
  const farPlayer = (): FlightState =>
    inFlight({ position: vec(4e8, 4e8, 4e8) });
  const origin = vec(1_000_000, 0, 0);

  function at(offset: Vec3): Vec3 {
    return vec(origin.x + offset.x, origin.y + offset.y, origin.z + offset.z);
  }

  it("orders by distance and then ascending id", () => {
    const world = createWorld(1);
    const self = spawnOk(world, { position: origin });
    const far = spawnOk(world, { position: at(vec(300, 0, 0)) });
    const tieA = spawnOk(world, { position: at(vec(0, 100, 0)) });
    const tieB = spawnOk(world, { position: at(vec(100, 0, 0)) });
    const tieC = spawnOk(world, { position: at(vec(0, 0, -100)) });
    const view = createWorldView(world, farPlayer(), layout);

    expect(view.scan(self.id, 1000)).toEqual([
      tieA.id,
      tieB.id,
      tieC.id,
      far.id,
    ]);
  });

  it("breaks a tie between the player and an entity by id", () => {
    const world = createWorld(1);
    const self = spawnOk(world, { position: origin });
    const e = spawnOk(world, { position: at(vec(100, 0, 0)) });
    const view = createWorldView(
      world,
      inFlight({ position: at(vec(0, 100, 0)) }),
      layout,
    );
    expect(view.scan(self.id, 1000)).toEqual([PLAYER_ID, e.id]);
  });

  it("includes an entity exactly at range and excludes one at range plus 1e-6", () => {
    const world = createWorld(1);
    const self = spawnOk(world, { position: origin });
    const exact = spawnOk(world, { position: at(vec(100, 0, 0)) });
    spawnOk(world, { position: at(vec(0, 100.000001, 0)) });
    const view = createWorldView(world, farPlayer(), layout);
    expect(view.scan(self.id, 100)).toEqual([exact.id]);
  });

  it("range 0 returns only bodies at exactly self's position, never self", () => {
    const world = createWorld(1);
    const self = spawnOk(world, { position: origin });
    spawnOk(world, { position: at(vec(1, 0, 0)) });
    const view = createWorldView(world, farPlayer(), layout);
    expect(view.scan(self.id, 0)).toEqual([]);

    const twin = spawnOk(world, { position: origin });
    expect(view.scan(self.id, 0)).toEqual([twin.id]);
  });

  it("returns [] for NaN, Infinity and negative ranges and for an invalid self", () => {
    const world = createWorld(1);
    const self = spawnOk(world, { position: origin });
    spawnOk(world, { position: at(vec(10, 0, 0)) });
    const dead = spawnOk(world, { position: at(vec(20, 0, 0)) });
    killEntity(world, dead.id);
    const view = createWorldView(world, farPlayer(), layout);

    expect(view.scan(self.id, 1000).length).toBe(1);
    for (const range of [Number.NaN, Number.POSITIVE_INFINITY, -1]) {
      expect(view.scan(self.id, range), `range ${String(range)}`).toEqual([]);
    }
    for (const invalid of [NO_ENTITY, 6, 99999, dead.id, Number.NaN]) {
      expect(view.scan(invalid, 1e13), `self ${String(invalid)}`).toEqual([]);
    }
  });

  it("never contains self and never lists a killed entity", () => {
    const world = createWorld(1);
    const self = spawnOk(world, { position: origin });
    const dead = spawnOk(world, { position: at(vec(10, 0, 0)) });
    const live = spawnOk(world, { position: at(vec(20, 0, 0)) });
    killEntity(world, dead.id);
    const view = createWorldView(world, farPlayer(), layout);
    const hits = view.scan(self.id, 1000);
    expect(hits).not.toContain(self.id);
    expect(hits).not.toContain(dead.id);
    expect(hits).toEqual([live.id]);
  });

  it("a kinds filter keeps only those kinds", () => {
    const world = createWorld(1);
    const self = spawnOk(world, { position: origin });
    const cargo = spawnOk(world, {
      kind: "cargo",
      scanClass: "CLASS_CARGO",
      position: at(vec(10, 0, 0)),
    });
    const ship = spawnOk(world, { position: at(vec(20, 0, 0)) });
    const view = createWorldView(world, farPlayer(), layout);

    expect(view.scan(self.id, 1000, { kinds: ["cargo"] })).toEqual([cargo.id]);
    expect(view.scan(self.id, 1000, { kinds: ["ship"] })).toEqual([ship.id]);
    expect(view.scan(self.id, 1e13, { kinds: ["player"] })).toEqual([
      PLAYER_ID,
    ]);
    expect(view.scan(self.id, 1000, { kinds: [] })).toEqual([]);
    expect(view.scan(self.id, 1000, {})).toEqual([cargo.id, ship.id]);
  });

  it("a wide scan lists statics, the player and entities in an independently computed order", () => {
    const world = createWorld(1);
    const self = spawnOk(world, { position: vec(0, 0, -1000) });
    const e2 = spawnOk(world, { position: vec(3000, 0, -1000) });
    const player = inFlight({ position: vec(0, 500, -1000) });
    const view = createWorldView(world, player, layout);

    const origin3 = vec(0, 0, -1000);
    const candidates: { id: EntityId; position: Vec3 }[] = [
      { id: PLANET_ID, position: layout.planet.position },
      { id: SUN_ID, position: layout.sun.position },
      { id: MAIN_STATION_ID, position: layout.station.position },
      { id: WITCHPOINT_BUOY_ID, position: layout.witchpoint.position },
      { id: STATION_NAV_BUOY_ID, position: layout.navBuoy.position },
      { id: PLAYER_ID, position: player.position },
      { id: e2.id, position: e2.position },
    ];
    const expected = candidates
      .map((c) => ({ id: c.id, d: distanceSquared(origin3, c.position) }))
      .sort((a, b) => a.d - b.d || a.id - b.id)
      .map((c) => c.id);

    expect(view.scan(self.id, 1e13)).toEqual(expected);
    // The same scan seen from a static body or from the player works too.
    expect(view.scan(MAIN_STATION_ID, 1e13)).not.toContain(MAIN_STATION_ID);
    expect(view.scan(PLAYER_ID, 1e13)).not.toContain(PLAYER_ID);
    expect(view.scan(PLAYER_ID, 1e13)).toContain(self.id);
  });
});

describe("the world holds no player (G-8)", () => {
  it("a view keeps the object it was created with; a new view reads the replacement", () => {
    const world = createWorld(1);
    const first = inFlight({ tick: 10, position: vec(1, 2, 3), speed: 4 });
    const second = inFlight({ tick: 99, position: vec(7, 8, 9), speed: 5 });
    const before = createWorldView(world, first, layout);
    const after = createWorldView(world, second, layout);

    expect(before.tick).toBe(10);
    expect(before.body(PLAYER_ID)?.position).toEqual(vec(1, 2, 3));
    expect(before.body(PLAYER_ID)?.speed).toBe(4);
    expect(after.tick).toBe(99);
    expect(after.body(PLAYER_ID)?.position).toEqual(vec(7, 8, 9));
    expect(after.body(PLAYER_ID)?.speed).toBe(5);
  });

  it("a view reads the live player each call", () => {
    const world = createWorld(1);
    const player = inFlight({ position: vec(1, 2, 3) });
    const view = createWorldView(world, player, layout);
    player.position = vec(4, 5, 6);
    expect(view.body(PLAYER_ID)?.position).toEqual(vec(4, 5, 6));
  });
});

describe("per-world ids (CONTEXT D-06 as amended 2026-11-12)", () => {
  it("a fresh world does not see another world's id 101, and cannot be written through it", () => {
    const a = createWorld(1);
    const b = createWorld(1);
    const entity = spawnOk(a);
    expect(entity.id).toBe(101);
    const player = inFlight();
    const viewA = createWorldView(a, player, layout);
    const viewB = createWorldView(b, player, layout);

    expect(viewA.isValid(101)).toBe(true);
    expect(viewB.isValid(101)).toBe(false);
    expect(viewB.body(101)).toBeUndefined();
    expect(viewB.ship(101)).toBeUndefined();

    const before = structuredClone(entity);
    createShipControl(b, 101, 5).setDesiredSpeed(101, 50);
    expect(entity).toEqual(before);
    expect(viewA.ship(101)?.desiredSpeed).toBe(7);

    for (const view of [viewA, viewB]) {
      for (const id of [1, 2, 3, 4, 5, PLAYER_ID]) {
        expect(view.isValid(id)).toBe(true);
      }
    }
  });
});

describe("the buoys in the view (Phase 18, PD-06)", () => {
  it("a pristine nav buoy is the layout body, the same position numbers", () => {
    const world = createWorld(7);
    const view = createWorldView(world, inFlight(), layout);
    expect(view.body(STATION_NAV_BUOY_ID)?.position).toEqual(
      layout.navBuoy.position,
    );
    expect(view.body(STATION_NAV_BUOY_ID)?.radius).toBe(layout.navBuoy.radius);
  });

  it("an offset nav buoy is reported at the layout position plus its offset", () => {
    const world = createWorld(7);
    world.buoys.navBuoy.offset = vec(3, 0, 0);
    const view = createWorldView(world, inFlight(), layout);
    const base = layout.navBuoy.position;
    expect(view.body(STATION_NAV_BUOY_ID)?.position).toEqual(
      vec(base.x + 3, base.y, base.z),
    );
    // the witchpoint beacon and the station are not affected
    expect(view.body(WITCHPOINT_BUOY_ID)?.position).toEqual(
      layout.witchpoint.position,
    );
    expect(view.body(MAIN_STATION_ID)?.position).toEqual(
      layout.station.position,
    );
  });

  it("a destroyed nav buoy is gone: no body, not valid, not scanned", () => {
    const world = createWorld(7);
    const a = spawnOk(world, { position: layout.navBuoy.position });
    world.staticHealth.navBuoy = 0;
    const view = createWorldView(world, inFlight(), layout);
    expect(view.body(STATION_NAV_BUOY_ID)).toBeUndefined();
    expect(view.isValid(STATION_NAV_BUOY_ID)).toBe(false);
    expect(view.scan(a.id, 1e13)).not.toContain(STATION_NAV_BUOY_ID);
    expect(view.scan(STATION_NAV_BUOY_ID, 1e13)).toEqual([]);
    // the station and the witchpoint beacon stay
    expect(view.isValid(MAIN_STATION_ID)).toBe(true);
    expect(view.isValid(WITCHPOINT_BUOY_ID)).toBe(true);
    expect(view.scan(a.id, 1e13)).toContain(WITCHPOINT_BUOY_ID);
  });

  it("a destroyed witchpoint beacon is gone and the nav buoy stays", () => {
    const world = createWorld(7);
    world.staticHealth.witchpoint = 0;
    const view = createWorldView(world, inFlight(), layout);
    expect(view.body(WITCHPOINT_BUOY_ID)).toBeUndefined();
    expect(view.isValid(WITCHPOINT_BUOY_ID)).toBe(false);
    expect(view.body(STATION_NAV_BUOY_ID)?.position).toEqual(
      layout.navBuoy.position,
    );
  });
});

describe("WorldView.shipStatus, Oolite's ship.status (todo 2026-12-02-ai-ship-status-launching-and-exiting)", () => {
  it("should read a ship as launching while its launch end lies ahead, and in flight once it has none", () => {
    // Arrange: `DockEntity.launchShip:` leaves the ship `STATUS_LAUNCHING`
    // until `launch_time + launch_delay` (`ShipEntity.m:2355-2363`), which
    // Wegolite keeps as the launch end in the AI's engine slots.
    const world = createWorld(1);
    const ship = spawnOk(world, { ai: createPriorityAi("test", 0) });
    const ai = ship.ai;
    if (ai === null) throw new Error("expected an AI");
    setLaunchEndTick(ai, 900);
    const view = createWorldView(world, inFlight(), layout);

    // Act
    const launching = view.shipStatus(ship.id);
    setLaunchEndTick(ai, 0);
    const inFlightAfter = view.shipStatus(ship.id);

    // Assert
    expect(launching).toBe("STATUS_LAUNCHING");
    expect(inFlightAfter).toBe("STATUS_IN_FLIGHT");
  });

  it("should read the main station as active (Universe.m:1602), the player, a buoy and a ship without AI in flight", () => {
    // Arrange
    const world = createWorld(1);
    const inert = spawnOk(world, { ai: null });
    const view = createWorldView(world, inFlight(), layout);

    // Act
    const statuses = [
      MAIN_STATION_ID,
      PLAYER_ID,
      WITCHPOINT_BUOY_ID,
      inert.id,
    ].map((id) => view.shipStatus(id));

    // Assert
    expect(statuses).toEqual([
      "STATUS_ACTIVE",
      "STATUS_IN_FLIGHT",
      "STATUS_IN_FLIGHT",
      "STATUS_IN_FLIGHT",
    ]);
  });

  it("should read a dead ship, an unknown id and no entity as dead", () => {
    // Arrange
    const world = createWorld(1);
    const ship = spawnOk(world);
    killEntity(world, ship.id);
    const view = createWorldView(world, inFlight(), layout);

    // Act
    const statuses = [ship.id, 9_999, NO_ENTITY].map((id) =>
      view.shipStatus(id),
    );

    // Assert
    expect(statuses).toEqual(["STATUS_DEAD", "STATUS_DEAD", "STATUS_DEAD"]);
  });
});

describe("the roster reads of the widened view (Phase 21, FOUND-20)", () => {
  it("reports bounty, role, group, energy, cargo, accuracy, escort slot and owner from the entity", () => {
    const world = createWorld(1);
    const leader = spawnOk(world, { role: "trader" });
    const pirate = spawnOk(world, {
      bounty: 30,
      role: "pirate",
      cargo: 5,
      maxEnergy: 120,
      escortSlot: 3,
      ownerId: leader.id,
    });
    pirate.groupId = pirate.id;
    pirate.steer.accuracy = 4;
    pirate.energy = 90;
    const view = createWorldView(world, inFlight(), layout);

    const seen = view.ship(pirate.id);
    expect(seen).toMatchObject({
      bounty: 30,
      role: "pirate",
      groupId: pirate.id,
      cargo: 5,
      energy: 90,
      maxEnergy: 120,
      accuracy: 4,
      escortSlot: 3,
      ownerId: leader.id,
    });
    expect(view.ship(leader.id)?.role).toBe("trader");
  });

  it("returns the standing given to createWorldView, as a copy", () => {
    const world = createWorld(1);
    const combat = createPlayerCombatState();
    combat.standing.legalStatus = 12;
    combat.standing.kills = 40;
    const view = createWorldView(world, inFlight(), layout, 0, combat);

    const first = mutable(view.playerStanding());
    expect(first).toEqual({ legalStatus: 12, kills: 40 });
    first.legalStatus = 99;
    first.kills = 0;
    expect(combat.standing).toEqual({ legalStatus: 12, kills: 40 });
    expect(view.playerStanding()).toEqual({ legalStatus: 12, kills: 40 });
    expect(view.playerStanding()).not.toBe(view.playerStanding());
    // The view reads the live standing on each call.
    combat.standing.kills = 41;
    expect(view.playerStanding().kills).toBe(41);
  });

  it("answers the fines mark of the player and of a live ship, read at the call", () => {
    const world = createWorld(1);
    const marked = spawnOk(world);
    marked.markedForFines = true;
    const unmarked = spawnOk(world);
    const combat = createPlayerCombatState();
    const view = createWorldView(world, inFlight(), layout, 0, combat);

    expect(view.markedForFines(PLAYER_ID)).toBe(false);
    combat.markedForFines = true;
    expect(view.markedForFines(PLAYER_ID)).toBe(true);
    expect(view.markedForFines(marked.id)).toBe(true);
    expect(view.markedForFines(unmarked.id)).toBe(false);
    // The station, an unknown id and a dead ship have no mark.
    expect(view.markedForFines(view.mainStation())).toBe(false);
    expect(view.markedForFines(9_999)).toBe(false);
    killEntity(world, marked.id);
    expect(view.markedForFines(marked.id)).toBe(false);
  });

  it("reports the pristine standing when none is passed", () => {
    const view = createWorldView(createWorld(1), inFlight(), layout);
    expect(view.playerStanding()).toEqual({ legalStatus: 0, kills: 0 });
  });

  it("resolves a group id to its live leader, else NO_ENTITY", () => {
    const world = createWorld(1);
    const founder = spawnOk(world);
    const other = spawnOk(world);
    const successor = spawnOk(world);
    world.groups.push(
      { id: founder.id, leader: founder.id },
      { id: other.id, leader: successor.id },
    );
    founder.groupId = founder.id;
    successor.groupId = other.id;
    const view = createWorldView(world, inFlight(), layout);

    expect(view.groupLeader(founder.id)).toBe(founder.id);
    expect(view.groupLeader(other.id)).toBe(successor.id);
    expect(view.groupLeader(successor.id)).toBe(NO_ENTITY);
    expect(view.groupLeader(NO_ENTITY)).toBe(NO_ENTITY);
    expect(view.groupLeader(1.5)).toBe(NO_ENTITY);
    expect(view.groupLeader(Number.NaN)).toBe(NO_ENTITY);
  });

  it("answers NO_ENTITY for every id when the world has no group", () => {
    const view = createWorldView(createWorld(1), inFlight(), layout);
    expect(view.groupLeader(101)).toBe(NO_ENTITY);
    expect(view.groupLeader(0)).toBe(NO_ENTITY);
  });

  it("answers the main station for group 3 without a record, and its members as the station alone (plan 25-12)", () => {
    const view = createWorldView(createWorld(1), inFlight(), layout);
    expect(view.groupLeader(3)).toBe(3);
    expect(view.groupMembers(3)).toEqual([3]);
    expect(view.groupLeader(4)).toBe(NO_ENTITY);
    expect(view.groupMembers(4)).toEqual([]);
  });

  it("groupLeader is total over arbitrary arguments and group lists", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.integer({ min: 101, max: 400 }), { maxLength: 12 }),
        fc.array(fc.integer({ min: 0, max: 400 }), { maxLength: 12 }),
        fc.array(fc.boolean(), { maxLength: 12 }),
        fc.array(fc.integer({ min: 0, max: 400 }), { maxLength: 12 }),
        fc.anything(),
        (groupIds, leaders, alive, memberships, arbitrary) => {
          const world = createWorld(1);
          // Spawned ships take ids from the first dynamic id up; the ones
          // flagged false die, so a leader id may name a live ship, a dead
          // one or none; each ship is in the group its membership names, so
          // a live leader may be in its group or out of it.
          const live = new Set<EntityId>();
          const groupOf = new Map<EntityId, EntityId>();
          alive.forEach((keep, index) => {
            const ship = spawnOk(world);
            ship.groupId = memberships[index] ?? NO_ENTITY;
            groupOf.set(ship.id, ship.groupId);
            if (keep) live.add(ship.id);
            else killEntity(world, ship.id);
          });
          groupIds.forEach((id, index) => {
            world.groups.push({ id, leader: leaders[index] ?? NO_ENTITY });
          });
          const view = createWorldView(world, inFlight(), layout);
          const probes: unknown[] = [
            arbitrary,
            Number.NaN,
            Number.POSITIVE_INFINITY,
            Number.NEGATIVE_INFINITY,
            -1,
            0.5,
            2 ** 53,
            ...groupIds,
          ];
          for (const probe of probes) {
            const result = view.groupLeader(probe as EntityId);
            const match = world.groups.find((group) => group.id === probe);
            // The main station leads group 3, with or without a record
            // (plan 25-12, `oolite-populator.js:2090`).
            expect(result).toBe(
              probe === 3
                ? 3
                : match === undefined ||
                    !live.has(match.leader) ||
                    groupOf.get(match.leader) !== match.id
                  ? NO_ENTITY
                  : match.leader,
            );
          }
        },
      ),
      { numRuns: 200 },
    );
  });
});

describe("the system facts (Phase 23, plan 23-04)", () => {
  it("should report the current system from the facts", () => {
    // Arrange
    const view = factsView(createWorld(1));

    // Act
    const info = view.systemInfo();

    // Assert
    expect(info).toEqual({ systemId: 0, galaxy: 2, government: 3, economy: 5 });
  });

  it("should list the other systems within a range, inclusive and ascending", () => {
    // Arrange: 1 is 6.8 LY away, 3 is 3.6 LY (tests/helpers/ai-facts.ts).
    const view = factsView(createWorld(1));

    // Act / Assert
    expect(view.systemsInRange(7)).toEqual([1, 3]);
    expect(view.systemsInRange(4)).toEqual([3]);
    expect(view.systemsInRange(1)).toEqual([]);
    expect(view.systemsInRange(Number.POSITIVE_INFINITY)).toEqual([
      1, 2, 3, 4, 5,
    ]);
  });

  it("should give Oolite's chart distance in light years, 0 here and -1 for an unknown system", () => {
    // Arrange
    const view = factsView(createWorld(1));

    // Act / Assert: 0.4 x the integer chart distance.
    expect(view.distanceToSystem(2)).toBe(0.4 * 34);
    expect(view.distanceToSystem(5)).toBe(0.4 * 120);
    expect(view.distanceToSystem(0)).toBe(0);
    expect(view.distanceToSystem(99)).toBe(-1);
  });

  it("should route by the fewest jumps, from here to the destination", () => {
    // Arrange: 2 is two jumps away through 1 (13.6 LY) and three through 3
    // and 4 (13.6 LY too); routeToSystem optimises by jumps by default.
    const view = factsView(createWorld(1));

    // Act / Assert
    expect(view.routeTo(2)).toEqual([0, 1, 2]);
    expect(view.routeTo(3)).toEqual([0, 3]);
    expect(view.routeTo(0)).toEqual([0]);
  });

  it("should find no route to an unreachable or unknown system", () => {
    // Arrange
    const view = factsView(createWorld(1));

    // Act / Assert
    expect(view.routeTo(5)).toEqual([]);
    expect(view.routeTo(99)).toEqual([]);
  });

  it("should answer every system fact with its empty value without the facts", () => {
    // Arrange
    const view = createWorldView(createWorld(1), inFlight(), layout);

    // Act / Assert
    expect(view.systemInfo()).toBeUndefined();
    expect(view.systemsInRange(7)).toEqual([]);
    expect(view.distanceToSystem(0)).toBe(-1);
    expect(view.routeTo(0)).toEqual([]);
  });
});

describe("the ship facts (Phase 23, plan 23-04)", () => {
  it("should report fuel injection from the injector flag, and scoops on every ship of a kind that always has them", () => {
    // Arrange
    const world = createWorld(1);
    const scooper = spawnOk(world, {
      specKey: "adder",
      hasInjectors: true,
      fuelAccumulator: 0,
    });
    const plain = spawnOk(world, { specKey: "test-ship" });
    const view = factsView(world);

    // Act / Assert
    expect(view.equipment(scooper.id, "EQ_FUEL_INJECTION")).toBe(true);
    expect(view.equipment(scooper.id, "EQ_FUEL_SCOOPS")).toBe(true);
    expect(view.equipment(scooper.id, "EQ_CARGO_SCOOPS")).toBe(true);
    expect(view.equipment(plain.id, "EQ_FUEL_INJECTION")).toBe(false);
    expect(view.equipment(plain.id, "EQ_FUEL_SCOOPS")).toBe(false);
    expect(view.equipment(plain.id, "EQ_CARGO_SCOOPS")).toBe(false);
  });

  it("should report scoops for the one ship of a kind with has_scoop 0.5 that rolled them", () => {
    // Arrange: the first draws of the two "scoop" forks of world seed 1 are
    // 0.8729 for id 101 and 0.4936 for id 102.
    const world = createWorld(1);
    const without = spawnOk(world, { specKey: "adder" });
    const fitted = spawnOk(world, { specKey: "adder" });
    const system = rowSystemFacts();
    const view = createWorldView(world, inFlight(), layout, 0, undefined, {
      system: {
        ...system,
        shipKinds: system.shipKinds.map((kind) => ({ ...kind, hasScoop: 0.5 })),
      },
    });

    // Act / Assert
    expect([without.id, fitted.id]).toEqual([101, 102]);
    expect(view.equipment(without.id, "EQ_FUEL_SCOOPS")).toBe(false);
    expect(view.equipment(without.id, "EQ_CARGO_SCOOPS")).toBe(false);
    expect(view.equipment(fitted.id, "EQ_FUEL_SCOOPS")).toBe(true);
    expect(view.equipment(fitted.id, "EQ_CARGO_SCOOPS")).toBe(true);
  });

  it("should report no ECM or missile for any ship, and no escape pod for a kind without a pod chance", () => {
    // Arrange
    const world = createWorld(1);
    const ship = spawnOk(world, {
      specKey: "adder",
      hasInjectors: true,
      fuelAccumulator: 0,
    });
    const view = factsView(world);

    // Act / Assert
    expect(view.equipment(ship.id, "EQ_ESCAPE_POD")).toBe(false);
    expect(view.equipment(ship.id, "EQ_ECM")).toBe(false);
    expect(view.equipment(ship.id, "EQ_MISSILE")).toBe(false);
  });

  it("should report no scoops without the facts", () => {
    // Arrange
    const world = createWorld(1);
    const ship = spawnOk(world, { specKey: "adder" });
    const view = createWorldView(world, inFlight(), layout);

    // Act / Assert
    expect(view.equipment(ship.id, "EQ_FUEL_SCOOPS")).toBe(false);
  });

  it("should report fuel in tenths, home and destination, and 0 or -1 for a missing ship", () => {
    // Arrange
    const world = createWorld(1);
    const ship = spawnOk(world, {
      fuel: 70,
      homeSystem: 4,
      destinationSystem: 7,
    });
    const unset = spawnOk(world);
    const view = factsView(world);

    // Act / Assert
    expect(view.fuel(ship.id)).toBe(70);
    expect(view.systems(ship.id)).toEqual({ home: 4, destination: 7 });
    expect(view.systems(unset.id)).toEqual({ home: -1, destination: -1 });
    expect(view.fuel(9_999)).toBe(0);
    expect(view.systems(9_999)).toEqual({ home: -1, destination: -1 });
  });

  it("should report a hyperspace motor from the kind's facts, none for a missing ship or without facts (plan 23-14)", () => {
    // Arrange: rowSystemFacts gives the adder a motor and test-ship none.
    const world = createWorld(1);
    const adder = spawnOk(world, { specKey: "adder" });
    const plain = spawnOk(world);
    const view = factsView(world);
    const bare = createWorldView(world, inFlight(), layout);

    // Act / Assert
    expect(view.hyperspaceMotor(adder.id)).toBe(true);
    expect(view.hyperspaceMotor(plain.id)).toBe(false);
    expect(view.hyperspaceMotor(9_999)).toBe(false);
    expect(view.hyperspaceMotor(PLAYER_ID)).toBe(false);
    expect(bare.hyperspaceMotor(adder.id)).toBe(false);
  });

  it("should report the hold from the kind's capacity and the ship's cargo", () => {
    // Arrange
    const world = createWorld(1);
    const partly = spawnOk(world, { specKey: "adder", cargo: 3 });
    const over = spawnOk(world, { specKey: "adder", cargo: 7 });
    const view = factsView(world);

    // Act / Assert
    expect(view.cargoSpace(partly.id)).toEqual({
      capacity: 5,
      used: 3,
      available: 2,
    });
    expect(view.cargoSpace(over.id)).toEqual({
      capacity: 5,
      used: 7,
      available: 0,
    });
    expect(view.cargoSpace(9_999)).toEqual({
      capacity: 0,
      used: 0,
      available: 0,
    });
  });

  it("should report the player's hold from the step's hold facts, as a pirate's victim scan reads it (plan 23.1-07)", () => {
    // Arrange: `cargoSpaceCapacity` is `maxAvailableCargoSpace` and the use
    // is the capacity less `availableCargoSpace`, which stops at 0
    // (`OOJSShip.m:836-846`, `ShipEntity.m:7198-7214`).
    const world = createWorld(1);
    const pod = { commodity: "food", amount: 1 } as const;
    // The held pods are the combat state's stored hold (Phase 24, D-01).
    const factsWith = (capacityPods: number, pods: number): NpcStepFacts => {
      const combat = createPlayerCombatState();
      combat.hold = Array.from({ length: pods }, () => ({ ...pod }));
      return npcStepFactsFor(
        {
          combat: {
            mounts: DEFAULT_LASER_MOUNTS,
            internalDamage: { items: [], capacityPods },
          },
        },
        combat,
      );
    };
    const holdOf = (facts: NpcStepFacts | undefined): CargoSpaceView =>
      createWorldView(
        world,
        inFlight(),
        layout,
        0,
        undefined,
        facts,
      ).cargoSpace(PLAYER_ID);

    // Act / Assert
    expect(holdOf(factsWith(35, 3))).toEqual({
      capacity: 35,
      used: 3,
      available: 32,
    });
    expect(holdOf(factsWith(20, 20))).toEqual({
      capacity: 20,
      used: 20,
      available: 0,
    });
    expect(holdOf(factsWith(20, 23))).toEqual({
      capacity: 20,
      used: 20,
      available: 0,
    });
    expect(
      holdOf(
        npcStepFactsFor(
          { combat: { mounts: DEFAULT_LASER_MOUNTS } },
          undefined,
        ),
      ),
    ).toEqual({ capacity: 0, used: 0, available: 0 });
    expect(holdOf(undefined)).toEqual({ capacity: 0, used: 0, available: 0 });
  });

  it("should place a ship's role in the compiled categories", () => {
    // Arrange
    const world = createWorld(1);
    const pirate = spawnOk(world, { role: "pirate" });
    const view = factsView(world);
    const withoutFacts = createWorldView(world, inFlight(), layout);

    // Act / Assert
    expect(view.shipInRoleCategory(pirate.id, "oolite-pirate")).toBe(true);
    expect(view.shipInRoleCategory(pirate.id, "oolite-trader")).toBe(false);
    expect(view.shipInRoleCategory(pirate.id, "no-such-category")).toBe(false);
    expect(view.shipInRoleCategory(PLAYER_ID, "oolite-pirate")).toBe(false);
    expect(withoutFacts.shipInRoleCategory(pirate.id, "oolite-pirate")).toBe(
      false,
    );
  });

  it("should derive a station's allegiance as the priority AI does", () => {
    // Arrange: far from the main station unless placed within 51200 m of it.
    const world = createWorld(1);
    const far = vec(
      layout.station.position.x + 200_000,
      layout.station.position.y,
      layout.station.position.z,
    );
    const near = vec(
      layout.station.position.x + 51_000,
      layout.station.position.y,
      layout.station.position.z,
    );
    const police = spawnOk(world, { scanClass: "CLASS_POLICE", position: far });
    const thargoid = spawnOk(world, {
      scanClass: "CLASS_THARGOID",
      position: far,
    });
    const wanted = spawnOk(world, { bounty: 20, position: far });
    const wantedNear = spawnOk(world, { bounty: 20, position: near });
    const neutral = spawnOk(world, { position: far });
    const neutralNear = spawnOk(world, { position: near });
    const view = factsView(world);

    // Act / Assert
    expect(view.stationAllegiance(MAIN_STATION_ID)).toBe("galcop");
    expect(view.stationAllegiance(police.id)).toBe("hunter");
    expect(view.stationAllegiance(thargoid.id)).toBe("thargoid");
    expect(view.stationAllegiance(wanted.id)).toBe("pirate");
    expect(view.stationAllegiance(wantedNear.id)).toBe("pirate");
    expect(view.stationAllegiance(neutral.id)).toBe("neutral");
    expect(view.stationAllegiance(neutralNear.id)).toBe("galcop");
    expect(view.stationAllegiance(PLANET_ID)).toBeUndefined();
    expect(view.stationAllegiance(PLAYER_ID)).toBeUndefined();
    expect(view.stationAllegiance(9_999)).toBeUndefined();
  });
});

describe("the course checks (Phase 23, plan 23-04)", () => {
  it("should name the planet when the course passes within 1.1 x the radii", () => {
    // Arrange
    const { world, self, from, to } = courseAcrossPlanet(0.5);
    const view = factsView(world, playerBeside(from));

    // Act
    const hazard = view.courseHazard(self, to, 0);

    // Assert
    expect(hazard).toBe(PLANET_ID);
  });

  it("should steer beside the planet, three parts back and one part out", () => {
    // Arrange: heuristic three (Universe.m:5379-5491) worked by hand for one
    // body: the waypoint is the planet's centre pushed by 0.25 x outward and
    // 0.75 x backward, scaled by the distance from the ship to that centre,
    // clamped to [1.25, 5] x 1.2 x the radii.
    const { world, self, from, to, centre, outward, back } =
      courseAcrossPlanet(0.5);
    const view = factsView(world, playerBeside(from));
    const cr = 1.2 * (layout.planet.radius + SHIP_RADIUS);
    const toCentre = Math.sqrt(distanceSquared(from, centre));
    const reach = Math.min(Math.max(toCentre, 1.25 * cr), 5 * cr);
    const expected = {
      x: centre.x + 0.25 * outward.x * reach + 0.75 * back.x * reach,
      y: centre.y + 0.25 * outward.y * reach + 0.75 * back.y * reach,
      z: centre.z + 0.25 * outward.z * reach + 0.75 * back.z * reach,
    };

    // Act
    const waypoint = view.safeCourse(self, to, 0);

    // Assert
    expect(waypoint).toBeDefined();
    expect(waypoint?.x).toBeCloseTo(expected.x, 3);
    expect(waypoint?.y).toBeCloseTo(expected.y, 3);
    expect(waypoint?.z).toBeCloseTo(expected.z, 3);
  });

  it("should keep the destination and name no hazard when the course is clear", () => {
    // Arrange: the line passes 3 radii from the planet's centre.
    const { world, self, from, to } = courseAcrossPlanet(3);
    const view = factsView(world, playerBeside(from));

    // Act / Assert
    expect(view.courseHazard(self, to, 0)).toBe(NO_ENTITY);
    expect(view.safeCourse(self, to, 0)).toEqual(to);
  });

  it("should name no hazard when the ship is already within range of the destination", () => {
    // Arrange
    const { world, self, from, to } = courseAcrossPlanet(0.5);
    const view = factsView(world, playerBeside(from));
    const range = Math.sqrt(distanceSquared(from, to)) + 1;

    // Act / Assert
    expect(view.courseHazard(self, to, range)).toBe(NO_ENTITY);
  });

  it("should answer undefined and NO_ENTITY for a ship it cannot locate", () => {
    // Arrange
    const view = factsView(createWorld(1));

    // Act / Assert
    expect(view.safeCourse(9_999, vec(0, 0, 0), 0)).toBeUndefined();
    expect(view.courseHazard(9_999, vec(0, 0, 0), 0)).toBe(NO_ENTITY);
  });
});

describe("SHARED_PARAM_KEYS (D-23)", () => {
  it("should be exactly cd, prole and crp, frozen", () => {
    // Act / Assert
    expect(SHARED_PARAM_KEYS).toEqual(["cd", "prole", "crp"]);
    expect(Object.isFrozen(SHARED_PARAM_KEYS)).toBe(true);
  });
});

describe("groupLeader and the dead leader (Phase 23, plan 23-34)", () => {
  it("should return a live leader", () => {
    // Arrange
    const world = createWorld(1);
    const leader = spawnOk(world);
    world.groups.push({ id: leader.id, leader: leader.id });
    leader.groupId = leader.id;

    // Act / Assert
    expect(
      createWorldView(world, inFlight(), layout).groupLeader(leader.id),
    ).toBe(leader.id);
  });

  it("should return NO_ENTITY for a live leader that left its group, as Oolite's removeShip: clears it", () => {
    // Arrange: the leader left the group alive, as a ship that abandons does
    // (`OOShipGroup.m:277-278`); the record still names it.
    const world = createWorld(1);
    const leader = spawnOk(world);
    const member = spawnOk(world);
    world.groups.push({ id: leader.id, leader: leader.id });
    member.groupId = leader.id;

    // Act
    const view = createWorldView(world, inFlight(), layout);

    // Assert
    expect(view.groupLeader(leader.id)).toBe(NO_ENTITY);
    expect(view.groupRecordLeader(leader.id)).toBe(NO_ENTITY);
  });

  it("should return NO_ENTITY on the next view once the leader is killed", () => {
    // Arrange
    const world = createWorld(1);
    const leader = spawnOk(world);
    const member = spawnOk(world);
    world.groups.push({ id: leader.id, leader: leader.id });
    member.groupId = leader.id;
    killEntity(world, leader.id);
    commitWorld(world);

    // Act
    const view = createWorldView(world, inFlight(), layout);

    // Assert
    expect(view.groupLeader(leader.id)).toBe(NO_ENTITY);
  });

  it("should return NO_ENTITY for a leader that retired", () => {
    // Arrange
    const world = createWorld(1);
    const founder = spawnOk(world);
    const leader = spawnOk(world);
    world.groups.push({ id: founder.id, leader: leader.id });
    retireShip(world, leader.id, "jumped");

    // Act / Assert
    expect(
      createWorldView(world, inFlight(), layout).groupLeader(founder.id),
    ).toBe(NO_ENTITY);
  });
});

describe("groupRecordLeader (Phase 26.1, D-07)", () => {
  it("should keep answering a leader that retired", () => {
    // Arrange
    const world = createWorld(1);
    const founder = spawnOk(world);
    const leader = spawnOk(world);
    world.groups.push({ id: founder.id, leader: leader.id });
    retireShip(world, leader.id, "jumped");

    // Act / Assert
    expect(
      createWorldView(world, inFlight(), layout).groupRecordLeader(founder.id),
    ).toBe(leader.id);
  });

  it("should answer the main station for its group and NO_ENTITY for an unknown group", () => {
    // Arrange
    const view = createWorldView(createWorld(1), inFlight(), layout);

    // Act / Assert
    expect(view.groupRecordLeader(STATION_GROUP_ID)).toBe(MAIN_STATION_ID);
    expect(view.groupRecordLeader(101)).toBe(NO_ENTITY);
    expect(view.groupRecordLeader(NO_ENTITY)).toBe(NO_ENTITY);
  });
});

describe("groupMembers and escortsOf (Phase 23, plan 23-34)", () => {
  it("should list the live members of a group in spawn order", () => {
    // Arrange
    const world = createWorld(1);
    const leader = spawnOk(world);
    const outsider = spawnOk(world);
    const first = spawnOk(world);
    const dead = spawnOk(world);
    const second = spawnOk(world);
    world.groups.push({ id: leader.id, leader: leader.id });
    for (const ship of [leader, first, dead, second]) ship.groupId = leader.id;
    killEntity(world, dead.id);

    // Act
    const members = createWorldView(world, inFlight(), layout).groupMembers(
      leader.id,
    );

    // Assert
    expect(members).toEqual([leader.id, first.id, second.id]);
    expect(members).not.toContain(outsider.id);
  });

  it("should list no member for a group id without a record", () => {
    // Arrange
    const world = createWorld(1);
    const ship = spawnOk(world);
    ship.groupId = ship.id;

    // Act / Assert
    expect(
      createWorldView(world, inFlight(), layout).groupMembers(ship.id),
    ).toEqual([]);
  });

  it("should list a mother's live escort ships by escort slot", () => {
    // Arrange
    const world = createWorld(1);
    const mother = spawnOk(world);
    const slot2 = spawnOk(world, { ownerId: mother.id, escortSlot: 2 });
    const slot0 = spawnOk(world, { ownerId: mother.id, escortSlot: 0 });
    const gone = spawnOk(world, { ownerId: mother.id, escortSlot: 1 });
    spawnOk(world, {
      kind: "cargo",
      specKey: "cargo",
      scanClass: "CLASS_CARGO",
      ai: null,
      ownerId: mother.id,
    });
    killEntity(world, gone.id);

    // Act
    const escorts = createWorldView(world, inFlight(), layout).escortsOf(
      mother.id,
    );

    // Assert
    expect(escorts).toEqual([slot0.id, slot2.id]);
  });
});

describe("defenseTargets, isFleeing, maxEscorts and the player's role weights (Phase 23, plan 23-34)", () => {
  it("should list the live defense targets only, though the stored list still holds a dead one", () => {
    // Arrange
    const world = createWorld(1);
    const ship = spawnOk(world, { ai: createPriorityAi("trader", 0) });
    const kept = spawnOk(world);
    const killed = spawnOk(world);
    const ai = aiOf(ship);
    const live = (id: EntityId) => world.store.get(id) !== undefined;
    addDefenseTarget(ai, kept.id, live);
    addDefenseTarget(ai, killed.id, live);
    killEntity(world, killed.id);

    // Act
    const targets = createWorldView(world, inFlight(), layout).defenseTargets(
      ship.id,
    );

    // Assert
    expect(targets).toEqual([kept.id]);
  });

  it("should list no defense target for a ship without a priority AI or a missing id", () => {
    // Arrange
    const world = createWorld(1);
    const ship = spawnOk(world);
    const view = createWorldView(world, inFlight(), layout);

    // Act / Assert
    expect(view.defenseTargets(ship.id)).toEqual([]);
    expect(view.defenseTargets(9_999)).toEqual([]);
  });

  it("should be fleeing exactly in FLEE_TARGET and FLEE_EVASIVE_ACTION", () => {
    // Arrange
    const world = createWorld(1);
    const fleeing = spawnOk(world);
    fleeing.nav.behaviour = "FLEE_TARGET";
    const evading = spawnOk(world);
    evading.nav.behaviour = "FLEE_EVASIVE_ACTION";
    const attacking = spawnOk(world);
    attacking.nav.behaviour = "ATTACK_TARGET";
    const evasive = spawnOk(world);
    evasive.nav.behaviour = "EVASIVE_ACTION";
    const view = createWorldView(world, inFlight(), layout);

    // Act / Assert
    expect(view.isFleeing(fleeing.id)).toBe(true);
    expect(view.isFleeing(evading.id)).toBe(true);
    expect(view.isFleeing(attacking.id)).toBe(false);
    expect(view.isFleeing(evasive.id)).toBe(false);
  });

  it("should call the player fleeing when the step's facts carry a status at or above CARGO", () => {
    // Arrange: `fleeingStatus >= PLAYER_FLEEING_CARGO` (OOJSShip.m:982-984),
    // carried as `playerFleeing` (plan 23.1-06).
    const facts: NpcStepFacts = { playerFleeing: true };
    const view = createWorldView(
      createWorld(1),
      inFlight({ speed: 350 }),
      layout,
      0,
      undefined,
      facts,
    );

    // Act / Assert
    expect(view.isFleeing(PLAYER_ID)).toBe(true);
  });

  it("should not call the player fleeing without the fleeing fact", () => {
    // Arrange
    const world = createWorld(1);
    const player = inFlight({ speed: 350 });
    const withEmptyFacts = createWorldView(
      world,
      player,
      layout,
      0,
      undefined,
      {},
    );
    const withoutFacts = createWorldView(world, player, layout);

    // Act / Assert
    expect(withEmptyFacts.isFleeing(PLAYER_ID)).toBe(false);
    expect(withoutFacts.isFleeing(PLAYER_ID)).toBe(false);
  });

  it("should cut the player's threat to a fifth while it is fleeing (OOJSShip.m:3904-3906)", () => {
    // Arrange: the player's hull facts as `stepSim` builds them.
    const world = createWorld(1);
    const player = inFlight({ speed: 350 });
    const base = npcStepFactsFor(
      { combat: { mounts: DEFAULT_LASER_MOUNTS } },
      createPlayerCombatState(),
      { player, layout, world },
      laveFixture().config,
    );
    const threatOf = (facts: NpcStepFacts): number =>
      createWorldView(
        world,
        player,
        layout,
        0,
        undefined,
        facts,
      ).threatAssessment(PLAYER_ID, true);

    // Act
    const steady = threatOf(base);
    const fleeing = threatOf({ ...base, playerFleeing: true });

    // Assert: `assessment *= 0.2`, above the 0.1 floor for the Cobra.
    expect(steady).toBeGreaterThan(0.5);
    expect(fleeing).toBeCloseTo(steady * 0.2, 12);
  });

  it("should read the escort capacity a priority ship's spawn packed", () => {
    // Arrange
    const world = createWorld(1);
    const anaconda = spawnOk(world, { ai: createPriorityAi("trader", 0, 5) });
    const inert = spawnOk(world, { ai: null });
    const view = createWorldView(world, inFlight(), layout);

    // Act / Assert
    expect(view.maxEscorts(anaconda.id)).toBe(5);
    expect(view.maxEscorts(inert.id)).toBe(0);
    expect(view.maxEscorts(9_999)).toBe(0);
  });

  it("should give the player eight player-unknown role weights", () => {
    // Arrange
    const view = createWorldView(createWorld(1), inFlight(), layout);

    // Act / Assert
    expect(view.playerRoleWeights()).toEqual(
      Array.from({ length: 8 }, () => "player-unknown"),
    );
  });
});

describe("sharedParam (D-23, Phase 23, plan 23-34)", () => {
  it("should read a started priority ship's player role", () => {
    // Arrange
    const world = createWorld(1);
    const target = startedShip(world);
    setPlayerRole(aiOf(target), "player-unknown");

    // Act / Assert
    expect(viewOf(world).sharedParam(target.id, "prole")).toBe(
      "player-unknown",
    );
  });

  it("should read null for a started ship that has not decided the player's role", () => {
    // Arrange
    const world = createWorld(1);
    const target = startedShip(world);

    // Act / Assert
    expect(viewOf(world).sharedParam(target.id, "prole")).toBeNull();
  });

  it("should read the four oolite_intership cargo fields and never the dropped-cargo record", () => {
    // Arrange
    const world = createWorld(1);
    const target = startedShip(world);
    const ai = aiOf(target);
    setCargoDemand(ai, "cargodemand", 3);
    setCargoDemand(ai, "cargodemanded", 2);
    setCargoDemand(ai, "cargodemandmet", 1);
    setCargoDemand(ai, "cargodemandpaid", 7);
    setCargoDemand(ai, "cargoDropped", 9);

    // Act
    const demand = viewOf(world).sharedParam(target.id, "cd");

    // Assert
    expect(demand).toEqual({
      cargodemand: 3,
      cargodemanded: 2,
      cargodemandmet: 1,
      cargodemandpaid: 7,
    });
  });

  it("should read the comms role and personality", () => {
    // Arrange
    const world = createWorld(1);
    const target = startedShip(world);
    setCommsRole(aiOf(target), "trader");
    setCommsPersonality(aiOf(target), "nervous");

    // Act / Assert
    expect(viewOf(world).sharedParam(target.id, "crp")).toEqual({
      role: "trader",
      personality: "nervous",
    });
  });

  it("should answer undefined for a priority ship not yet started", () => {
    // Arrange
    const world = createWorld(1);
    const target = spawnOk(world, { ai: createPriorityAi("trader", 0) });

    // Act / Assert
    expect(viewOf(world).sharedParam(target.id, "crp")).toBeUndefined();
  });

  it("should answer undefined for a ship running a non-priority AI", () => {
    // Arrange
    const world = createWorld(1);
    const target = spawnOk(world, {
      ai: createFlightScriptAi(0, { script: "station" }),
    });
    const inert = spawnOk(world, { ai: null });
    const view = viewOf(world);

    // Act / Assert
    expect(view.sharedParam(target.id, "crp")).toBeUndefined();
    expect(view.sharedParam(inert.id, "crp")).toBeUndefined();
  });

  it("should answer undefined for a dead target", () => {
    // Arrange
    const world = createWorld(1);
    const target = startedShip(world);
    setPlayerRole(aiOf(target), "player-unknown");
    killEntity(world, target.id);

    // Act / Assert
    expect(viewOf(world).sharedParam(target.id, "prole")).toBeUndefined();
  });

  it("should answer undefined for a key outside the shared set", () => {
    // Arrange
    const world = createWorld(1);
    const target = startedShip(world);
    const view = viewOf(world);

    // Act
    // @ts-expect-error a key outside SHARED_PARAM_KEYS is a type error
    const tree: unknown = view.sharedParam(target.id, "tree");
    // @ts-expect-error a key outside SHARED_PARAM_KEYS is a type error
    const proto: unknown = view.sharedParam(target.id, "__proto__");

    // Assert
    expect(tree).toBeUndefined();
    expect(proto).toBeUndefined();
  });

  it("should hand out a copy the caller cannot write the target through", () => {
    // Arrange
    const world = createWorld(1);
    const target = startedShip(world);
    setCommsRole(aiOf(target), "trader");
    const view = viewOf(world);
    const first = view.sharedParam(target.id, "crp");
    if (first === undefined) throw new Error("no comms state");

    // Act
    mutable(first).role = "pirate";

    // Assert
    expect(view.sharedParam(target.id, "crp")?.role).toBe("trader");
  });
});

describe("sharedParam within one tick (D-23, both id orders)", () => {
  it("should let a higher-id reader see the role a lower-id target wrote in the same tick", () => {
    // Arrange
    const world = createWorld(1);
    const writer = startedShip(world);
    const reader = startedShip(world);

    // Act
    const seen = stepSharedRoles(world, writer.id, reader.id, 1);

    // Assert
    expect(seen).toEqual(["player-unknown"]);
  });

  it("should let a lower-id reader see it at its next think", () => {
    // Arrange
    const world = createWorld(1);
    const reader = startedShip(world);
    const writer = startedShip(world);

    // Act
    const seen = stepSharedRoles(world, writer.id, reader.id, 2);

    // Assert
    expect(seen).toEqual([null, "player-unknown"]);
  });
});

describe("WorldView.roleInCategory (Ship.roleIsInCategory, plan 23-38)", () => {
  it("should be true for a role its category lists", () => {
    // Arrange
    const view = factsView(createWorld(1));

    // Act
    const listed = view.roleInCategory("trader", "oolite-trader");

    // Assert
    expect(listed).toBe(true);
  });

  it("should be false for a role outside the category", () => {
    // Arrange
    const view = factsView(createWorld(1));

    // Act
    const outside = view.roleInCategory("pirate", "oolite-trader");

    // Assert
    expect(outside).toBe(false);
  });

  it("should be false for a category the facts do not list", () => {
    // Arrange
    const view = factsView(createWorld(1));

    // Act
    const unknown = view.roleInCategory("trader", "oolite-bounty-hunter");

    // Assert
    expect(unknown).toBe(false);
  });

  it("should be false for the empty role the AI passes for an undefined player role", () => {
    // Arrange
    const view = factsView(createWorld(1));

    // Act
    const empty = view.roleInCategory("", "oolite-trader");

    // Assert
    expect(empty).toBe(false);
  });

  it("should be false without the system facts", () => {
    // Arrange
    const view = viewOf(createWorld(1));

    // Act
    const without = view.roleInCategory("trader", "oolite-trader");

    // Assert
    expect(without).toBe(false);
  });

  it("should agree with shipInRoleCategory for a spawned trader", () => {
    // Arrange
    const world = createWorld(1);
    const trader = spawnOk(world, { role: "trader" });
    const view = factsView(world);

    // Act
    const answers = ["oolite-trader", "oolite-pirate", "oolite-unknown"].map(
      (category) => [
        view.shipInRoleCategory(trader.id, category),
        view.roleInCategory("trader", category),
      ],
    );

    // Assert
    expect(answers).toEqual([
      [true, true],
      [false, false],
      [false, false],
    ]);
  });
});

describe("WorldView.threatAssessment of the main station and the buoys (plan 25-12)", () => {
  // Oolite assesses a station or a buoy from its shipdata (a Coriolis full
  // assessment is about 24.6 plus its drawn accuracy over 5); Wegolite answers
  // 0 until the station AI of Phase 25 brings station hull facts. Todo
  // `2026-12-02-station-threat-assessment.md`; plan 23-25 adds the FIDELITY
  // row. This test fails, as a tripwire, once a station or a buoy is assessed.
  it("should answer the main station's figure from its shipdata and its accuracy (plan 25-12)", () => {
    // Arrange
    const world = createWorld(1);
    const view = factsView(world);
    const f = Math.fround;
    const accuracy = stationAccuracy(world);
    // OOJSShip.m:3811-3836, each GLfloat step as Oolite takes it: 2.5, speed
    // (0 - 300) / 1000 and (0 - 200) / 500, energy (25000 - 200) / 1000, no
    // missile, no turret.
    const hull = 2.5 + f(-0.3) + f(-0.4) + f(24.8) + 0 + 0;
    // :3839-3881: accuracy / 5, no forward weapon (-1, then -1.5), the ECM.
    const full = hull + f(f(accuracy) / 5) + -1 - 1.5 + 0.5;
    // :3894-3897: more than one weapon facing.
    const quick = hull + 0.5;

    // Act
    const fullAnswer = view.threatAssessment(MAIN_STATION_ID, true);
    const quickAnswer = view.threatAssessment(MAIN_STATION_ID, false);

    // Assert
    expect(fullAnswer).toBe(full);
    expect(quickAnswer).toBe(quick);
    expect(quick).toBeCloseTo(27.1, 5);
  });

  it.each([
    ["the witchpoint buoy", WITCHPOINT_BUOY_ID],
    ["the navigation buoy", STATION_NAV_BUOY_ID],
  ])(
    "should answer %s's figure from the buoy's shipdata and its accuracy (plan 25-12)",
    (_name, id) => {
      // Arrange
      const world = createWorld(1);
      const view = factsView(world);
      const f = Math.fround;
      const accuracy = staticAccuracy(world, id);
      // Energy (250 - 200) / 1000; no ECM.
      const hull = 2.5 + f(-0.3) + f(-0.4) + f(0.05) + 0 + 0;
      const raw = hull + f(f(accuracy) / 5) + -1 - 1.5;
      // :3908-3911: never below 0.1.
      const full = raw < 0.1 ? 0.1 : raw;
      const quick = hull + 0.5;

      // Act
      const answers = [
        view.threatAssessment(id, true),
        view.threatAssessment(id, false),
      ];

      // Assert
      expect(answers).toEqual([full, quick]);
    },
  );

  it("should answer 0 for a destroyed buoy, the planet and the sun", () => {
    // Arrange
    const world = createWorld(1);
    world.staticHealth.witchpoint = 0;
    const view = factsView(world);

    // Act
    const answers = [WITCHPOINT_BUOY_ID, PLANET_ID, SUN_ID].map((id) => [
      view.threatAssessment(id, true),
      view.threatAssessment(id, false),
    ]);

    // Assert
    expect(answers).toEqual([
      [0, 0],
      [0, 0],
      [0, 0],
    ]);
  });
});

describe("WorldView.targetWeaponRange (Oolite's [target weaponRange], plan 23.1-05)", () => {
  // Ranges from `weapon_info` in equipment.plist: pulse 12500, beam 15000,
  // military 30000 metres; no weapon is `getWeaponRangeFromType(nil)`, 0.
  const BEAM_ROW: NpcStepFacts = {
    flight: [
      {
        specKey: "test-ship",
        maxFlightSpeed: 300,
        maxFlightRoll: 2,
        maxFlightPitch: 1,
        thrust: 15,
        mass: 0,
        forwardWeapon: "EQ_WEAPON_BEAM_LASER",
      },
    ],
  };

  it("should report an NPC's compiled forward weapon from the flight facts", () => {
    // Arrange
    const world = createWorld(1);
    const ship = spawnOk(world);
    const view = createWorldView(world, inFlight(), layout, 0, undefined, {
      ...BEAM_ROW,
    });

    // Act
    const range = view.targetWeaponRange(ship.id);

    // Assert
    expect(range).toBe(15000);
  });

  it("should report the populator's forward weapon over the compiled one", () => {
    // Arrange
    const world = createWorld(1);
    const armed = spawnOk(world, {
      weaponTypes: {
        fore: "EQ_WEAPON_MILITARY_LASER",
        aft: null,
        port: null,
        starboard: null,
      },
    });
    const disarmed = spawnOk(world, {
      weaponTypes: { fore: NO_LASER, aft: null, port: null, starboard: null },
    });
    const view = createWorldView(world, inFlight(), layout, 0, undefined, {
      ...BEAM_ROW,
    });

    // Act + Assert
    expect(view.targetWeaponRange(armed.id)).toBe(30000);
    expect(view.targetWeaponRange(disarmed.id)).toBe(0);
  });

  it("should report the target's loaded weapon: the aft weapon after an aft attempt, the forward one after a forward attempt (plan 23.1-12)", () => {
    // Oolite's `[target weaponRange]` is the target's ivar, which its last
    // fire attempt loaded (ShipEntity.m:10013-10014, 10051-10052); the drain
    // records that attempt as `weapon.loadedFacing` (plan 23.1-04).
    const world = createWorld(1);
    const compiled = spawnOk(world);
    const overridden = spawnOk(world, {
      weaponTypes: {
        fore: "EQ_WEAPON_MILITARY_LASER",
        aft: "EQ_WEAPON_PULSE_LASER",
        port: null,
        starboard: null,
      },
    });
    const view = createWorldView(world, inFlight(), layout, 0, undefined, {
      flight: [
        {
          specKey: "test-ship",
          maxFlightSpeed: 300,
          maxFlightRoll: 2,
          maxFlightPitch: 1,
          thrust: 15,
          mass: 0,
          forwardWeapon: "EQ_WEAPON_BEAM_LASER",
          aftWeapon: "EQ_WEAPON_MINING_LASER",
        },
      ],
    });

    // forward loaded at spawn: the compiled beam 15000, the overriding military 30000
    expect(view.targetWeaponRange(compiled.id)).toBe(15000);
    expect(view.targetWeaponRange(overridden.id)).toBe(30000);

    // after an aft attempt: the compiled aft mining laser 12500, the
    // overriding aft pulse 12500 (both differ from their forward weapon)
    compiled.weapon.loadedFacing = "aft";
    overridden.weapon.loadedFacing = "aft";
    expect(view.targetWeaponRange(compiled.id)).toBe(12500);
    expect(view.targetWeaponRange(overridden.id)).toBe(12500);

    // a corrupt aft override holds no weapon (T-23.1-43)
    overridden.weaponTypes.aft = "EQ_WEAPON_THARGOID_LASER";
    expect(view.targetWeaponRange(overridden.id)).toBe(0);

    // the next forward attempt loads the forward weapon again
    compiled.weapon.loadedFacing = "fore";
    expect(view.targetWeaponRange(compiled.id)).toBe(15000);
  });

  it("should report 0 for an NPC whose kind has no flight row", () => {
    // Arrange
    const world = createWorld(1);
    const ship = spawnOk(world);
    const view = createWorldView(world, inFlight(), layout);

    // Act + Assert
    expect(view.targetWeaponRange(ship.id)).toBe(0);
  });

  it("should report the player's laser on the current view's facing (currentWeaponStats)", () => {
    // Arrange
    const world = createWorld(1);
    const player = inFlight();
    const combat = createPlayerCombatState();
    const options = {
      combat: {
        mounts: {
          fore: "EQ_WEAPON_PULSE_LASER",
          aft: "EQ_WEAPON_MILITARY_LASER",
          port: NO_LASER,
          starboard: NO_LASER,
        },
      },
    } as const;
    const rangeIn = (view: Facing): number => {
      combat.view = view;
      const facts = npcStepFactsFor(options, combat);
      return createWorldView(
        world,
        player,
        layout,
        0,
        undefined,
        facts,
      ).targetWeaponRange(PLAYER_ID);
    };

    // Act + Assert
    expect(rangeIn("fore")).toBe(12500);
    expect(rangeIn("aft")).toBe(30000);
    expect(rangeIn("port")).toBe(0);
  });

  it("should report 0 for the player without a combat state", () => {
    // Arrange
    const world = createWorld(1);
    const facts = npcStepFactsFor(
      { combat: { mounts: DEFAULT_LASER_MOUNTS } },
      undefined,
    );

    // Act
    const view = createWorldView(
      world,
      inFlight(),
      layout,
      0,
      undefined,
      facts,
    );

    // Assert
    expect(view.targetWeaponRange(PLAYER_ID)).toBe(0);
  });

  it("should report 0 for the station, the buoys, the planet, the sun, a dead ship and an unknown id", () => {
    // Arrange
    const world = createWorld(1);
    const dead = spawnOk(world);
    killEntity(world, dead.id);
    const view = createWorldView(world, inFlight(), layout, 0, undefined, {
      ...BEAM_ROW,
    });

    // Act
    const ranges = [
      MAIN_STATION_ID,
      WITCHPOINT_BUOY_ID,
      STATION_NAV_BUOY_ID,
      PLANET_ID,
      SUN_ID,
      dead.id,
      9999,
    ].map((id) => view.targetWeaponRange(id));

    // Assert
    expect(ranges).toEqual([0, 0, 0, 0, 0, 0, 0]);
  });
});

describe("WorldView.distanceTravelled (Oolite's ship.distanceTravelled, plan 23.1-08)", () => {
  it("should report a live ship's odometer in metres", () => {
    // Arrange
    const world = createWorld(1);
    const ship = spawnOk(world);
    ship.odometer = Math.fround(25_000.25);
    const view = viewOf(world);

    // Act / Assert
    expect(view.distanceTravelled(ship.id)).toBe(25_000.25);
  });

  it("should report 0 for a spawned ship that has not flown", () => {
    // Arrange
    const world = createWorld(1);
    const ship = spawnOk(world);

    // Act / Assert
    expect(viewOf(world).distanceTravelled(ship.id)).toBe(0);
  });

  it("should report 0 for the player, the statics, a dead ship and an unknown id", () => {
    // Arrange
    const world = createWorld(1);
    const dead = spawnOk(world);
    dead.odometer = 30_000;
    killEntity(world, dead.id);
    const view = viewOf(world);

    // Act
    const answers = [
      PLAYER_ID,
      MAIN_STATION_ID,
      PLANET_ID,
      SUN_ID,
      WITCHPOINT_BUOY_ID,
      STATION_NAV_BUOY_ID,
      dead.id,
      NO_ENTITY,
      9_999,
    ].map((id) => view.distanceTravelled(id));

    // Assert
    expect(answers).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0]);
  });
});

describe("WorldView.locationFromCode (Oolite's system.locationFromCode, plan 23.1-08)", () => {
  const CODES: readonly LocationCode[] = [
    "LANE_WP",
    "LANE_WS",
    "LANE_PS",
    "LANE_WPS",
    "STATION_AEGIS",
    "WITCHPOINT",
  ];

  /** A draw source answering `u` and counting its calls. */
  function counting(u: number): { random: () => number; calls: () => number } {
    let calls = 0;
    return {
      random: () => {
        calls += 1;
        return u;
      },
      calls: () => calls,
    };
  }

  /** `locationByCode` on the stream that one caller draw `u` seeds. */
  function sampled(code: LocationCode, u: number): Vec3 {
    const rng = createRngState(Math.floor(u * 4_294_967_296));
    return locationByCode(rng, code, layout).position;
  }

  /** Distance of `p` from the line through `a` and `b`. */
  function offLine(p: Vec3, a: Vec3, b: Vec3): number {
    const d = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
    const w = { x: p.x - a.x, y: p.y - a.y, z: p.z - a.z };
    const t =
      (w.x * d.x + w.y * d.y + w.z * d.z) / (d.x * d.x + d.y * d.y + d.z * d.z);
    return Math.hypot(w.x - t * d.x, w.y - t * d.y, w.z - t * d.z);
  }

  it.each(CODES)(
    "should answer the %s point locationByCode draws, from exactly one caller draw",
    (code) => {
      // Arrange
      const view = viewOf(createWorld(1));
      const source = counting(0.375);

      // Act
      const point = view.locationFromCode(code, source.random);

      // Assert
      expect(point).toEqual(sampled(code, 0.375));
      expect(source.calls()).toBe(1);
    },
  );

  it("should answer another point for another draw, and the same for the same draw", () => {
    // Arrange
    const view = viewOf(createWorld(1));

    // Act
    const first = view.locationFromCode("LANE_WP", () => 0.25);
    const again = view.locationFromCode("LANE_WP", () => 0.25);
    const other = view.locationFromCode("LANE_WP", () => 0.75);

    // Assert
    expect(again).toEqual(first);
    expect(other).not.toEqual(first);
  });

  it("should answer a point inside each code's region for any caller draw", () => {
    // Arrange
    const view = viewOf(createWorld(1));
    const origin = vec(0, 0, 0);
    const near = (r: number): number => r * (1 + 1e-9) + 1e-6;

    fc.assert(
      fc.property(fc.integer({ min: 0, max: 4_294_967_295 }), (k) => {
        const u = k / 4_294_967_296;

        // Act
        const at = (code: LocationCode): Vec3 =>
          view.locationFromCode(code, () => u);
        const witch = at("WITCHPOINT");
        const aegis = at("STATION_AEGIS");
        const fromStation = Math.hypot(
          aegis.x - layout.station.position.x,
          aegis.y - layout.station.position.y,
          aegis.z - layout.station.position.z,
        );

        // Assert
        expect(Math.hypot(witch.x, witch.y, witch.z)).toBeLessThanOrEqual(
          near(layout.scannerRange),
        );
        expect(fromStation).toBeLessThanOrEqual(near(layout.scannerRange * 2));
        expect(fromStation).toBeGreaterThanOrEqual(
          layout.station.radius * 1.2 * (1 - 1e-9),
        );
        expect(
          offLine(at("LANE_WP"), origin, layout.planet.position),
        ).toBeLessThanOrEqual(near(LANE_WIDTH));
        expect(
          offLine(at("LANE_WS"), origin, layout.sun.position),
        ).toBeLessThanOrEqual(near(LANE_WIDTH));
        expect(
          offLine(at("LANE_PS"), layout.planet.position, layout.sun.position),
        ).toBeLessThanOrEqual(near(LANE_WIDTH));
      }),
      { numRuns: 100 },
    );
  });

  it.each(CODES)(
    "should answer the WITCHPOINT region for %s in a system without a sun or a planet (OOJSSystem.m:893-895)",
    (code) => {
      // Arrange
      const source = counting(0.625);

      // Act
      const point = locationFromLayout(layout, false, code, source.random);

      // Assert
      expect(point).toEqual(sampled("WITCHPOINT", 0.625));
      expect(source.calls()).toBe(1);
    },
  );

  it("should answer the code's own region in a system with both bodies", () => {
    // Act / Assert
    for (const code of CODES) {
      expect(
        locationFromLayout(layout, true, code, () => 0.625),
        code,
      ).toEqual(sampled(code, 0.625));
    }
  });
});

describe("WorldView.heatInsulation (Oolite's ship.heatInsulation, Phase 30 D-05)", () => {
  it("should answer the entity's own insulation", () => {
    // Arrange
    const world = createWorld(1);
    const courier = spawnOk(world, { heatInsulation: 6 });
    const view = viewOf(world);

    // Act / Assert
    expect(view.heatInsulation(courier.id)).toBe(6);
  });

  it("should answer the pristine 1 for a ship spawned without one and for an id that is gone", () => {
    // Arrange
    const world = createWorld(1);
    const plain = spawnOk(world);
    const view = viewOf(world);

    // Act / Assert
    expect(view.heatInsulation(plain.id)).toBe(1);
    expect(view.heatInsulation(9_999)).toBe(1);
  });
});

describe("WorldView.randomSpatial (Oolite's Vector3D.random(), Phase 30 D-05)", () => {
  /** A draw source answering `u` and counting its calls. */
  function counting(u: number): { random: () => number; calls: () => number } {
    let calls = 0;
    return {
      random: () => {
        calls += 1;
        return u;
      },
      calls: () => calls,
    };
  }

  it("should answer randomSpatial(rng, 1) on the stream that exactly one caller draw seeds", () => {
    // Arrange
    const view = viewOf(createWorld(1));
    const source = counting(0.375);
    const expected = randomSpatial(
      createRngState(Math.floor(0.375 * 4_294_967_296)),
      1,
    ).position;

    // Act
    const v = view.randomSpatial(source.random);

    // Assert
    expect(v).toEqual(expected);
    expect(source.calls()).toBe(1);
  });

  it("should answer another vector for another draw, and the same for the same draw", () => {
    // Arrange
    const view = viewOf(createWorld(1));

    // Act
    const first = view.randomSpatial(() => 0.25);
    const again = view.randomSpatial(() => 0.25);
    const other = view.randomSpatial(() => 0.75);

    // Assert
    expect(again).toEqual(first);
    expect(other).not.toEqual(first);
  });

  it("should always answer a finite vector in the unit ball from exactly one draw", () => {
    // Arrange
    const view = viewOf(createWorld(1));

    fc.assert(
      fc.property(fc.integer({ min: 0, max: 4_294_967_295 }), (k) => {
        const source = counting(k / 4_294_967_296);

        // Act
        const v = view.randomSpatial(source.random);

        // Assert
        expect(Number.isFinite(v.x + v.y + v.z)).toBe(true);
        expect(Math.hypot(v.x, v.y, v.z)).toBeLessThanOrEqual(1 + 1e-12);
        expect(source.calls()).toBe(1);
      }),
      { numRuns: 200 },
    );
  });
});

describe("the plan 23-34 members over arbitrary worlds", () => {
  it("should always answer a documented value for every id and never throw", () => {
    fc.assert(
      fc.property(rosterArb(), factsArb(), (roster, facts) => {
        // Arrange
        const world = rosterWorld(roster);
        const view = createWorldView(
          world,
          inFlight(),
          layout,
          0,
          undefined,
          facts,
        );

        // Act / Assert
        expect(view.playerScore()).toBe(facts.playerScore ?? 0);
        expect(view.playerRoleWeights()).toEqual(
          Array.from({ length: 8 }, () => "player-unknown"),
        );
        for (const id of probeIds(world)) {
          expect([0, 1, 2, 3]).toContain(view.alertCondition(id));
          expect(typeof view.hasHostileTarget(id)).toBe("boolean");
          expect(typeof view.isFleeing(id)).toBe("boolean");
          // D-29 (plan 23.1-07): the missile term adds 0, so only the fuel
          // term can count, and only for a live ship.
          expect([0, 1]).toContain(view.damageAssessment(id));
          if (view.ship(id) === undefined) {
            expect(view.damageAssessment(id)).toBe(0);
          }
          const capacity = view.maxEscorts(id);
          expect(Number.isInteger(capacity) && capacity >= 0).toBe(true);
          for (const target of view.defenseTargets(id)) {
            expect(view.isValid(target)).toBe(true);
          }
          for (const member of view.groupMembers(id)) {
            // The main station leads group 3 from outside the store (plan 25-12).
            if (member === MAIN_STATION_ID && id === 3) continue;
            expect(view.ship(member)?.groupId).toBe(id);
          }
          for (const escort of view.escortsOf(id)) {
            expect(view.ship(escort)?.ownerId).toBe(id);
          }
          for (const key of SHARED_PARAM_KEYS) {
            const value = view.sharedParam(id, key);
            // The main station answers its decided role (plan 25-12).
            if (value !== undefined && id !== MAIN_STATION_ID) {
              expect(view.ship(id)).toBeDefined();
            }
          }
        }
      }),
      { numRuns: 200 },
    );
  });

  it("should never let a caller change the world or a later answer through a returned object", () => {
    fc.assert(
      fc.property(rosterArb(), factsArb(), (roster, facts) => {
        // Arrange
        const world = rosterWorld(roster);
        const view = createWorldView(
          world,
          inFlight(),
          layout,
          0,
          undefined,
          facts,
        );
        const ids = probeIds(world);
        const before = serializeWorldSection(world);
        const answersBefore = rosterAnswers(view, ids);

        // Act: corrupt every array and object the members hand out.
        scribble(view.playerRoleWeights());
        for (const id of ids) {
          scribble(view.defenseTargets(id));
          scribble(view.groupMembers(id));
          scribble(view.escortsOf(id));
          for (const key of SHARED_PARAM_KEYS) {
            scribble(view.sharedParam(id, key));
          }
        }

        // Assert
        expect(serializeWorldSection(world)).toBe(before);
        expect(rosterAnswers(view, ids)).toEqual(answersBefore);
      }),
      { numRuns: 200 },
    );
  });
});

describe("the plan 23-38 members over arbitrary worlds", () => {
  it("should always answer a finite threat of at least 0.1 for a live ship, the main station, a live buoy and the player with facts, and 0 otherwise", () => {
    fc.assert(
      fc.property(
        rosterArb(),
        fc.array(hullModArb()),
        threatFactsArb(),
        (roster, mods, facts) => {
          // Arrange
          const world = rosterWorld(roster);
          world.store.live.forEach((entity, i) => {
            const mod = mods[i];
            if (mod === undefined) return;
            entity.steer.accuracy = mod.accuracy;
            entity.maxEnergy = mod.maxEnergy;
            entity.weaponTypes.fore = mod.fore;
            entity.weaponTypes.aft = mod.aft;
            entity.hasInjectors = mod.injector;
            entity.scanClass = mod.scanClass;
          });
          const view = createWorldView(
            world,
            inFlight(),
            layout,
            0,
            undefined,
            facts,
          );

          // Act / Assert
          for (const id of probeIds(world)) {
            const assessed =
              world.store.get(id) !== undefined ||
              (id === PLAYER_ID && facts.playerThreat !== undefined) ||
              id === MAIN_STATION_ID ||
              ((id === WITCHPOINT_BUOY_ID || id === STATION_NAV_BUOY_ID) &&
                view.isValid(id));
            for (const full of [true, false]) {
              const threat = view.threatAssessment(id, full);
              if (assessed) {
                expect(Number.isFinite(threat) && threat >= 0.1).toBe(true);
              } else {
                expect(threat).toBe(0);
              }
            }
            const maxSpeed = view.ship(id)?.maxSpeed ?? 0;
            expect(Number.isFinite(maxSpeed) && maxSpeed >= 0).toBe(true);
          }
          for (const role of ["", "trader", "pirate", "player-unknown"]) {
            for (const category of ["oolite-trader", "oolite-pirate", "x"]) {
              expect(typeof view.roleInCategory(role, category)).toBe(
                "boolean",
              );
            }
          }
        },
      ),
      { numRuns: 200 },
    );
  });
});

// Helpers for the plan 23-34 properties

/** How one ship of an arbitrary roster is built; ids are indices into the roster. */
interface RosterShip {
  readonly behaviour: BehaviourId;
  /** The roster index of the target (out of range: no ship). */
  readonly target: number;
  readonly group: number;
  readonly owner: number;
  readonly escortSlot: number;
  readonly ai: "none" | "unstarted" | "started" | "script";
  readonly defends: readonly number[];
  readonly role: string | null;
  readonly dies: boolean;
}

const ROSTER_BEHAVIOURS: readonly BehaviourId[] = [
  "IDLE",
  "ATTACK_TARGET",
  "FLEE_TARGET",
  "FLEE_EVASIVE_ACTION",
  "AVOID_COLLISION",
  "FORMATION_FORM_UP",
];

function rosterArb(): fc.Arbitrary<readonly RosterShip[]> {
  const index = fc.integer({ min: -1, max: 9 });
  return fc.array(
    fc.record({
      behaviour: fc.constantFrom(...ROSTER_BEHAVIOURS),
      target: index,
      group: index,
      owner: index,
      escortSlot: fc.integer({ min: 0, max: 15 }),
      ai: fc.constantFrom("none", "unstarted", "started", "script"),
      defends: fc.array(index),
      role: fc.option(fc.constantFrom("player-unknown", "trader")),
      dies: fc.boolean(),
    }),
    { maxLength: 8 },
  );
}

function factsArb(): fc.Arbitrary<NpcStepFacts> {
  return fc.record(
    {
      playerAlert: fc.integer({ min: 0, max: 3 }),
      playerScore: fc.nat(),
      playerIdentTarget: fc.integer({ min: 100, max: 110 }),
    },
    { requiredKeys: [] },
  );
}

/** A per-ship change of the hull inputs the threat assessment reads (plan 23-38). */
function hullModArb() {
  const override = fc.constantFrom(null, NO_LASER, ...LASER_KEYS, "EQ_BOGUS");
  return fc.record({
    accuracy: fc.oneof(
      fc.constant(ACCURACY_UNRESOLVED),
      fc.double({ min: -5, max: 10, noNaN: true }),
    ),
    maxEnergy: fc.double({ min: 0, max: 1e6, noNaN: true }),
    fore: override,
    aft: override,
    injector: fc.boolean(),
    scanClass: fc.constantFrom(
      "CLASS_NEUTRAL" as const,
      "CLASS_THARGOID" as const,
      "CLASS_POLICE" as const,
    ),
  });
}

/** The facts the threat assessment reads: the kind facts, a flight table, the player's hull and score. */
function threatFactsArb(): fc.Arbitrary<NpcStepFacts> {
  const mount = fc.constantFrom(NO_LASER, ...LASER_KEYS);
  return fc.record(
    {
      system: fc.constant(rowSystemFacts()),
      flight: fc
        .double({ min: 0, max: 1e6, noNaN: true })
        .map((maxFlightSpeed) => [
          {
            specKey: "test-ship",
            maxFlightSpeed,
            maxFlightRoll: 1,
            maxFlightPitch: 1,
            thrust: 10,
            mass: 0,
            forwardWeapon: NO_LASER,
          },
        ]),
      playerScore: fc.nat(),
      playerThreat: fc.record({
        maxFlightSpeed: fc.double({ min: 0, max: 1e6, noNaN: true }),
        maxEnergy: fc.double({ min: 0, max: 1e6, noNaN: true }),
        missileCapacity: fc.nat({ max: 32 }),
        weapons: fc.record({
          fore: mount,
          aft: mount,
          port: mount,
          starboard: mount,
        }),
        hasEcm: fc.boolean(),
        hasFuelInjection: fc.boolean(),
      }),
    },
    { requiredKeys: [] },
  );
}

/** Build the roster: ids are assigned in order, then links, AIs, groups and deaths. */
function rosterWorld(roster: readonly RosterShip[]): World {
  const world = createWorld(1);
  const ships = roster.map((spec, i) =>
    spawnOk(world, {
      position: vec(1_000 + 3_000 * i, 2_000, -3_000),
      ai:
        spec.ai === "none"
          ? null
          : spec.ai === "script"
            ? createFlightScriptAi(0, { script: "station" })
            : createPriorityAi("trader", 0, i),
    }),
  );
  const idOf = (index: number): EntityId => ships[index]?.id ?? NO_ENTITY;
  roster.forEach((spec, i) => {
    const ship = ships[i];
    if (ship === undefined) return;
    ship.nav.behaviour = spec.behaviour;
    ship.nav.targetId = idOf(spec.target);
    ship.ownerId = idOf(spec.owner);
    ship.steer.escortSlot = spec.escortSlot;
    const group = idOf(spec.group);
    if (group !== NO_ENTITY) {
      ship.groupId = group;
      if (!world.groups.some((record) => record.id === group)) {
        world.groups.push({ id: group, leader: group });
      }
    }
    const ai = ship.ai;
    if (ai === null) return;
    if (spec.ai === "started") {
      writeConstructorState(ai, 7_200);
      setPlayerRole(ai, spec.role);
      setCargoDemand(ai, "cargodemand", i);
    }
    for (const defended of spec.defends) {
      addDefenseTarget(
        ai,
        idOf(defended),
        (id) => world.store.get(id) !== undefined,
      );
    }
  });
  world.groups.sort((a, b) => a.id - b.id);
  roster.forEach((spec, i) => {
    const ship = ships[i];
    if (spec.dies && ship !== undefined) killEntity(world, ship.id);
  });
  return world;
}

/** Every id class: statics, the player, the roster (live and dead), unused and malformed. */
function probeIds(world: World): EntityId[] {
  return [
    NO_ENTITY,
    PLANET_ID,
    SUN_ID,
    MAIN_STATION_ID,
    WITCHPOINT_BUOY_ID,
    STATION_NAV_BUOY_ID,
    PLAYER_ID,
    ...world.store.live.map((entity) => entity.id),
    9_999,
    -1,
    0.5,
    Number.NaN,
  ];
}

function rosterAnswers(view: WorldView, ids: readonly EntityId[]) {
  return {
    weights: view.playerRoleWeights(),
    score: view.playerScore(),
    ids: ids.map((id) => ({
      alert: view.alertCondition(id),
      hostile: view.hasHostileTarget(id),
      fleeing: view.isFleeing(id),
      capacity: view.maxEscorts(id),
      defense: view.defenseTargets(id),
      members: view.groupMembers(id),
      escorts: view.escortsOf(id),
      shared: SHARED_PARAM_KEYS.map((key) => view.sharedParam(id, key)),
    })),
  };
}

function scribble(value: unknown): void {
  if (typeof value !== "object" || value === null) return;
  for (const key of Reflect.ownKeys(value)) {
    if (key !== "length") Reflect.set(value, key, -12_345);
  }
  if (Array.isArray(value)) Reflect.set(value, value.length, -12_345);
}

// Helpers for the plan 23-34 members

function aiOf(entity: { readonly ai: AiComponent | null }): AiComponent {
  if (entity.ai === null) throw new Error("the ship has no AI");
  return entity.ai;
}

/** A ship whose priority AI has run Oolite's constructor (`isStarted`). */
function startedShip(world: World) {
  const ship = spawnOk(world, { ai: createPriorityAi("trader", 0) });
  writeConstructorState(aiOf(ship), 7_200);
  return ship;
}

function viewOf(world: World): WorldView {
  return createWorldView(world, inFlight(), layout);
}

/**
 * Step the world `ticks` times with a module under which `writer` decides the
 * player's role in every think and `reader` reads it through `sharedParam`.
 */
function stepSharedRoles(
  world: World,
  writer: EntityId,
  reader: EntityId,
  ticks: number,
): (string | null | undefined)[] {
  const seen: (string | null | undefined)[] = [];
  const module: AiModule = {
    think: (ctx) => {
      if (ctx.self === writer) setPlayerRole(ctx.ai, "player-unknown");
      if (ctx.self === reader) seen.push(ctx.view.sharedParam(writer, "prole"));
    },
  };
  const player = inFlight();
  for (let i = 0; i < ticks; i += 1) {
    player.tick += 1;
    stepWorld(world, player, layout, DT, { priority: module });
  }
  return seen;
}

// Helpers for the Phase 23 facts

const SHIP_RADIUS = 50;

function factsView(world: World, player: FlightState = inFlight()): WorldView {
  return createWorldView(world, player, layout, 0, undefined, {
    system: rowSystemFacts(),
  });
}

/** The player 400 km off the course, out of the way. */
function playerBeside(near: Vec3): FlightState {
  return inFlight({ position: vec(near.x, near.y + 400_000, near.z) });
}

function unit(v: Vec3): Vec3 {
  const length = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
  return { x: v.x / length, y: v.y / length, z: v.z / length };
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

/**
 * A ship four planet radii before the planet and a destination four radii
 * past it, on a line square to the planet-station axis and `offset` radii from
 * the planet's centre, so the station is never near the line.
 */
function courseAcrossPlanet(offset: number) {
  const centre = layout.planet.position;
  const radius = layout.planet.radius;
  const toStation = unit({
    x: layout.station.position.x - centre.x,
    y: layout.station.position.y - centre.y,
    z: layout.station.position.z - centre.z,
  });
  const along = unit(cross(toStation, { x: 0, y: 1, z: 0 }));
  const outward = unit(cross(along, toStation));
  const at = (t: number): Vec3 => ({
    x: centre.x + t * radius * along.x + offset * radius * outward.x,
    y: centre.y + t * radius * along.y + offset * radius * outward.y,
    z: centre.z + t * radius * along.z + offset * radius * outward.z,
  });
  const from = at(-4);
  const to = at(4);
  const world = createWorld(1);
  const self = spawnOk(world, { position: from, radius: SHIP_RADIUS }).id;
  const back = unit({
    x: from.x - centre.x,
    y: from.y - centre.y,
    z: from.z - centre.z,
  });
  return { world, self, from, to, centre, outward, back };
}
