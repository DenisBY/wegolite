// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The launch half of the WORLD-09 stand-in (plan 23-18, D-04): a ship
 * launched from the main station appears in the dock slot, flies out along the
 * slot axis with the station's roll, and starts its AI at the launch end,
 * before `shipLaunchedFromStation`.
 *
 * Expected values come from Oolite (pin 7437f22): `DockEntity.launchShip:`
 * (`DockEntity.m:804-856`: the dock's position, the dock times the station's
 * orientation turned a quarter about the launch vector when the slot's
 * aspect and the hull's differ, `0.5 x maxFlightSpeed`, the station's roll,
 * a launch delay of `(port_corridor + 2 x port_dimensions.z) / launchSpeed`)
 * and the launching branch of `update:` (`ShipEntity.m:2347-2370`: no AI until
 * `getTime > launch_time + launch_delay`, strictly, then `aiStarted` and
 * `shipLaunchedFromStation`). The Lave Coriolis port is 250 m deep and its
 * dock lies outside the station's box, so `port_corridor` is 0; the
 * Cobra Mk III trader's `maxFlightSpeed` is 300 (`ships-npc.json`).
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { conditionAllEscortsInFlight } from "../../../src/sim/ai/priority/conditions-combat.js";
import {
  setParameter,
  setPriorities,
} from "../../../src/sim/ai/priority/engine.js";
import { makePriorityAi } from "../../../src/sim/ai/priority/engine.js";
import { checkScannerWithPredicate } from "../../../src/sim/ai/priority/helpers.js";
import {
  isStarted,
  primaryAggressor,
  setDockInstruction,
  setLaunchEndTick,
  writeConstructorState,
} from "../../../src/sim/ai/priority/state.js";
import { createPriorityAi } from "../../../src/sim/ai/priority.js";
import type {
  AiComponent,
  AiContext,
  AiEvent,
  AiModule,
} from "../../../src/sim/ai/types.js";
import {
  dockSnapshot,
  shipIsInDockingCorridor,
  wegoliteShipBox,
} from "../../../src/sim/dock/corridor.js";
import { DEFAULT_LASER_MOUNTS } from "../../../src/sim/combat/mounts.js";
import { portFrame } from "../../../src/sim/dock/port-frame.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import type { FlightMode, FlightState } from "../../../src/sim/flight/state.js";
import {
  add,
  axisAngle,
  dot,
  rotate,
  scale,
  sub,
  vec,
} from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import { npcStepFactsFor } from "../../../src/sim/sim.js";
import { DT } from "../../../src/sim/time.js";
import type { DebrisModel } from "../../../src/sim/world/debris.js";
import {
  dockingCorridorIsEmpty,
  dockingPortOf,
  launchFromStation,
  notePlayerLaunch,
} from "../../../src/sim/world/departure.js";
import type {
  DockingPort,
  LaunchPlayer,
  LaunchResult,
} from "../../../src/sim/world/departure.js";
import type { Entity, SpawnInit } from "../../../src/sim/world/entity.js";
import { createShipControl } from "../../../src/sim/world/control-impl.js";
import { ensureStationGroup } from "../../../src/sim/world/group-members.js";
import type { EntityId } from "../../../src/sim/world/ids.js";
import {
  MAIN_STATION_ID,
  STATION_GROUP_ID,
} from "../../../src/sim/world/ids.js";
import {
  MAX_UINT32,
  STATION_ALERT_RED,
} from "../../../src/sim/world/limits.js";
import { stepWorld } from "../../../src/sim/world/step.js";
import type { AiRegistry } from "../../../src/sim/world/step.js";
import { createWorldView } from "../../../src/sim/world/view-impl.js";
import {
  createStationRecord,
  createWorld,
  postAiEvent,
  spawnEntity,
} from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import {
  laveDockGeometry,
  placeShipInPortFrame,
} from "../../helpers/dock-pose.js";
import {
  FIXTURE_PLATE,
  FIXTURE_POD,
  FIXTURE_WRECKS,
  debrisFixture,
} from "../../helpers/debris-fixture.js";
import { dockingFacts, npcHullBoxes } from "../../helpers/docking-port.js";
import { laveFixture } from "../../helpers/lave.js";
import { realNpcFlightTable } from "../../helpers/npc-flight.js";
import { listFilesUnder, withoutComments } from "../../guards/source-scan.js";

const { layout } = laveFixture();
const TRADER = "cobra3-trader";
const TRADER_RADIUS = 72.69734954833984;
/** Half the trader's `maxFlightSpeed` of 300 (`DockEntity.m:814`). */
const LAUNCH_SPEED = 150;
/** `(port_corridor + 2 x port depth) / launchSpeed` = (0 + 2 x 250) / 150 s. */
const LAUNCH_DELAY_S = (0 + 2 * 250) / LAUNCH_SPEED;

describe("launchFromStation", () => {
  it("should place the ship at the dock, nose out along the slot axis, at half its top speed", () => {
    // Arrange
    const world = createWorld(23_18);
    const frame = portFrame(layout, 0);

    // Act
    const ship = launched(
      world,
      launchFromStation(world, lavePort(0), dockedPlayer(), traderInit(), 0),
    );

    // Assert
    expect(ship.position).toEqual(frame.origin);
    expect(dot(forwardOf(ship), frame.k)).toBeCloseTo(1, 12);
    expect(ship.speed).toBe(LAUNCH_SPEED);
    expect(ship.nav.desiredSpeed).toBe(LAUNCH_SPEED);
    // `launched` is Oolite's `defenders_launched`, counted when the station
    // queues a police or defence ship (plan 25-14), never by the launch.
    expect(world.station.launched).toBe(0);
  });

  it("should start the ship inside the slot, its tail in the tunnel and its hull in the lane", () => {
    // Arrange
    const world = createWorld(23_18);

    // Act
    const ship = launched(
      world,
      launchFromStation(world, lavePort(0), dockedPlayer(), traderInit(), 0),
    );

    // Assert
    const box = portBoxOf(ship, 0);
    const geometry = laveDockGeometry();
    expect(box.min.z).toBeLessThan(0);
    expect(box.max.x).toBeLessThan(geometry.corridor.ww);
    expect(box.min.x).toBeGreaterThan(-geometry.corridor.ww);
    expect(box.max.y).toBeLessThan(geometry.corridor.hh);
    expect(box.min.y).toBeGreaterThan(-geometry.corridor.hh);
  });

  it("should turn the wider-than-tall trader a quarter about the launch axis for the taller-than-wide Coriolis slot", () => {
    // Arrange
    const world = createWorld(23_18);
    const frame = portFrame(layout, 0);

    // Act
    const ship = launched(
      world,
      launchFromStation(world, lavePort(0), dockedPlayer(), traderInit(), 0),
    );

    // Assert: the wings lie along the slot's long side, the port's up axis.
    expect(Math.abs(dot(rightOf(ship), frame.j))).toBeCloseTo(1, 12);
    expect(Math.abs(dot(upOf(ship), frame.i))).toBeCloseTo(1, 12);
  });

  it("should launch in the slot as it stands at the station's angle", () => {
    // Arrange
    const world = createWorld(23_18);
    const angle = 1.25;
    const frame = portFrame(layout, angle);

    // Act
    const ship = launched(
      world,
      launchFromStation(
        world,
        lavePort(angle),
        dockedPlayer(),
        traderInit(),
        0,
      ),
    );

    // Assert
    expect(Math.abs(dot(upOf(ship), frame.i))).toBeCloseTo(1, 12);
  });

  it("should refuse an init with no AI, spawning nothing and leaving the station record alone", () => {
    // Arrange
    const world = createWorld(23_18);

    // Act
    const result = launchFromStation(
      world,
      lavePort(0),
      dockedPlayer(),
      { ...traderInit(), ai: null },
      0,
    );

    // Assert
    expect(result).toEqual({ kind: "refused", reason: "notPriority" });
    expect(world.store.live).toHaveLength(0);
    expect(world.station).toEqual(createStationRecord());
  });

  it("should refuse an init whose AI is another module, spawning nothing and leaving the station record alone", () => {
    // Arrange
    const world = createWorld(23_18);
    const testPilot: AiComponent = {
      aiKey: "test-pilot",
      params: {},
      wakeTick: 0,
      nextThinkTick: 0,
    };

    // Act
    const result = launchFromStation(
      world,
      lavePort(0),
      dockedPlayer(),
      { ...traderInit(), ai: testPilot },
      0,
    );

    // Assert
    expect(result).toEqual({ kind: "refused", reason: "notPriority" });
    expect(world.store.live).toHaveLength(0);
    expect(world.station).toEqual(createStationRecord());
  });
});

describe("a launch through the world step (D-04, WORLD-09)", () => {
  it("should fly out along the slot axis with the station's roll while launching", () => {
    // Arrange
    const run = launchRun();

    // Act
    const samples = run.untilLaunchEnd();

    // Assert: on the axis, nose out, the wings along the slot as it turns.
    for (const { ship, angle } of samples) {
      const frame = portFrame(layout, angle);
      const offAxis = sub(ship.position, frame.origin);
      const along = dot(offAxis, frame.k);
      expect(
        Math.hypot(dot(offAxis, frame.i), dot(offAxis, frame.j)),
      ).toBeLessThan(1e-6 * Math.max(1, along));
      expect(dot(forwardOf(ship), frame.k)).toBeCloseTo(1, 9);
      expect(Math.abs(dot(upOf(ship), frame.i))).toBeCloseTo(1, 9);
    }
    expect(samples.length).toBeGreaterThan(1);
  });

  it("should leave the station's collision sphere before its launch end and never touch the hull on the way", () => {
    // Arrange
    const run = launchRun();
    const box = wegoliteShipBox(traderBox());

    // Act
    const samples = run.untilLaunchEnd();

    // Assert
    const last = samples.at(-1);
    expect(last).toBeDefined();
    if (last === undefined) return;
    expect(distanceFromStation(last.ship.position)).toBeGreaterThan(
      layout.station.radius + TRADER_RADIUS,
    );
    for (const { ship, angle } of samples) {
      const touching =
        distanceFromStation(ship.position) <
        layout.station.radius + TRADER_RADIUS;
      if (!touching) continue;
      expect(
        shipIsInDockingCorridor(
          layout,
          angle,
          laveDockGeometry(),
          ship,
          box,
          true,
        ),
      ).toBe(true);
    }
  });

  it("should run no think before the launch end and start the ship on the first tick past the launch delay", () => {
    // Arrange
    const run = launchRun();

    // Act
    run.untilLaunchEnd();
    run.step();

    // Assert
    expect(run.thinks()).toEqual([launchEndTick(0)]);
  });

  it("should start the AI and only then deliver shipLaunchedFromStation, once, in the same tick", () => {
    // Arrange
    const run = launchRun();

    // Act
    run.untilLaunchEnd();
    run.step();

    // Assert
    const end = launchEndTick(0);
    expect(run.log).toEqual([
      { tick: end, what: "think" },
      { tick: end, what: "shipLaunchedFromStation", a: MAIN_STATION_ID },
    ]);
    const ai = run.ship().ai;
    expect(ai).not.toBeNull();
    if (ai === null) return;
    expect(isStarted(ai)).toBe(true);
    expect(ai.wakeTick).toBeGreaterThan(end);
  });

  it("should take no draw from the ship's streams while it launches", () => {
    // Arrange
    const run = launchRun();
    const atLaunch = { ...run.ship().rng };

    // Act
    run.untilLaunchEnd();

    // Assert
    expect(run.ship().rng).toEqual(atLaunch);
  });

  it("should keep an aggressor that attacked the ship while it launched through its start", () => {
    // Arrange
    const run = launchRun();
    const attacker: EntityId = 4242;
    run.stepTo(10);
    postAiEvent(run.world, {
      to: run.ship().id,
      name: "shipAttacked",
      a: attacker,
    });

    // Act
    run.untilLaunchEnd();
    run.step();

    // Assert
    const ai = run.ship().ai;
    expect(ai).not.toBeNull();
    if (ai === null) return;
    expect(isStarted(ai)).toBe(true);
    expect(primaryAggressor(ai)).toBe(attacker);
  });
});

describe("dockingCorridorIsEmpty", () => {
  it("should hold launches while the launch block lies ahead and release them on its tick", () => {
    // Arrange
    const world = createWorld(23_18);
    world.station.launchBlockedUntil = 720;

    // Act
    const before = dockingCorridorIsEmpty(
      world,
      lavePort(0),
      dockedPlayer(),
      719,
    );
    const on = dockingCorridorIsEmpty(world, lavePort(0), dockedPlayer(), 720);

    // Assert
    expect(before).toBe(false);
    expect(on).toBe(true);
  });

  it("should be blocked by a ship over 1000 kg within 2 km of the port inside the launch cone, and move the block 2 s ahead", () => {
    // Arrange
    const world = createWorld(23_18);
    spawnShipAt(world, offAxis(1000, 0));

    // Act
    const empty = dockingCorridorIsEmpty(
      world,
      lavePort(0),
      dockedPlayer(),
      500,
    );

    // Assert
    expect(empty).toBe(false);
    expect(world.station.launchBlockedUntil).toBe(500 + 240);
  });

  it("should not be blocked by a ship just outside the cos 0.86 cone, and be blocked just inside it", () => {
    // Arrange
    const outside = createWorld(23_18);
    spawnShipAt(outside, offAxis(1000, degrees(32)));
    const inside = createWorld(23_18);
    spawnShipAt(inside, offAxis(1000, degrees(29)));

    // Act
    const outsideEmpty = dockingCorridorIsEmpty(
      outside,
      lavePort(0),
      dockedPlayer(),
      0,
    );
    const insideEmpty = dockingCorridorIsEmpty(
      inside,
      lavePort(0),
      dockedPlayer(),
      0,
    );

    // Assert
    expect(outsideEmpty).toBe(true);
    expect(Object.hasOwn(outside.station, "launchBlockedUntil")).toBe(false);
    expect(insideEmpty).toBe(false);
  });

  it("should not be blocked by a ship more than 2 km from the port entrance, and be blocked by one inside 2 km", () => {
    // Arrange
    const far = createWorld(23_18);
    spawnShipAt(far, offAxis(2001, 0));
    const near = createWorld(23_18);
    spawnShipAt(near, offAxis(1999, 0));

    // Act
    const farEmpty = dockingCorridorIsEmpty(
      far,
      lavePort(0),
      dockedPlayer(),
      0,
    );
    const nearEmpty = dockingCorridorIsEmpty(
      near,
      lavePort(0),
      dockedPlayer(),
      0,
    );

    // Assert
    expect(farEmpty).toBe(true);
    expect(nearEmpty).toBe(false);
  });

  it("should not be blocked by a ship beyond 5 km of the station", () => {
    // Arrange
    const world = createWorld(23_18);
    spawnShipAt(world, offAxis(6000, 0));

    // Act
    const empty = dockingCorridorIsEmpty(world, lavePort(0), dockedPlayer(), 0);

    // Assert
    expect(empty).toBe(true);
  });

  it("should not be blocked by a ship of 1000 kg or less, and be blocked by one just over", () => {
    // Arrange
    const light = createWorld(23_18);
    spawnShipAt(light, offAxis(1000, 0));
    const heavy = createWorld(23_18);
    spawnShipAt(heavy, offAxis(1000, 0));

    // Act
    const lightEmpty = dockingCorridorIsEmpty(
      light,
      portWithTraderMass(1000),
      dockedPlayer(),
      0,
    );
    const heavyEmpty = dockingCorridorIsEmpty(
      heavy,
      portWithTraderMass(1000.5),
      dockedPlayer(),
      0,
    );

    // Assert
    expect(lightEmpty).toBe(true);
    expect(heavyEmpty).toBe(false);
  });

  // Oolite weighs every `isShip` entity over 1000 kg (`DockEntity.m:931`), and
  // wreckage, pods and plates are ShipEntities: a wreck of a heavy victim holds
  // the launch, while a pod (993.37 kg) or a plate (273.44 kg) never does.
  it("should be blocked by a wreck over 1000 kg in the cone, but not by a pod or a plate there", () => {
    // Arrange
    const [wreckModel] = FIXTURE_WRECKS;
    if (wreckModel === undefined) throw new Error("no wreck model");
    const withWreck = createWorld(23_18);
    spawnDebrisAt(withWreck, "wreckage", wreckModel, offAxis(1000, 0));
    const withPodAndPlate = createWorld(23_18);
    spawnDebrisAt(withPodAndPlate, "cargo", FIXTURE_POD, offAxis(1000, 0));
    spawnDebrisAt(withPodAndPlate, "cargo", FIXTURE_PLATE, offAxis(900, 0));

    // Act
    const wreckEmpty = dockingCorridorIsEmpty(
      withWreck,
      lavePortWithDebris(),
      dockedPlayer(),
      500,
    );
    const podEmpty = dockingCorridorIsEmpty(
      withPodAndPlate,
      lavePortWithDebris(),
      dockedPlayer(),
      500,
    );

    // Assert
    expect(wreckEmpty).toBe(false);
    expect(withWreck.station.launchBlockedUntil).toBe(500 + 240);
    expect(podEmpty).toBe(true);
    expect(Object.hasOwn(withPodAndPlate.station, "launchBlockedUntil")).toBe(
      false,
    );
  });

  it("should weigh a wreck by its scaled mass: not blocked at 990 kg, blocked at 1010 kg", () => {
    // Arrange: a wreck's mass scales with the cube of its radius over the
    // model's (`rescaleBy:`, `Universe.m:5505`), so a small victim's wreck
    // weighs under 1000 kg.
    const [wreckModel] = FIXTURE_WRECKS;
    if (wreckModel === undefined) throw new Error("no wreck model");
    const light = createWorld(23_18);
    spawnDebrisAt(light, "wreckage", wreckModel, offAxis(1000, 0), 990);
    const heavy = createWorld(23_18);
    spawnDebrisAt(heavy, "wreckage", wreckModel, offAxis(1000, 0), 1010);

    // Act
    const lightEmpty = dockingCorridorIsEmpty(
      light,
      lavePortWithDebris(),
      dockedPlayer(),
      0,
    );
    const heavyEmpty = dockingCorridorIsEmpty(
      heavy,
      lavePortWithDebris(),
      dockedPlayer(),
      0,
    );

    // Assert
    expect(lightEmpty).toBe(true);
    expect(heavyEmpty).toBe(false);
  });

  it("should not be blocked by a heavy wreck outside the launch cone or beyond 2 km of the port", () => {
    // Arrange
    const [wreckModel] = FIXTURE_WRECKS;
    if (wreckModel === undefined) throw new Error("no wreck model");
    const world = createWorld(23_18);
    spawnDebrisAt(world, "wreckage", wreckModel, offAxis(1000, degrees(32)));
    spawnDebrisAt(world, "wreckage", wreckModel, offAxis(2001, 0));

    // Act
    const empty = dockingCorridorIsEmpty(
      world,
      lavePortWithDebris(),
      dockedPlayer(),
      0,
    );

    // Assert
    expect(empty).toBe(true);
  });

  it("should weigh wrecks with the debris content the step facts carry", () => {
    // Arrange: the port the world step builds from `npcStepFactsFor`, with
    // the app's debris content in the combat options.
    const [wreckModel] = FIXTURE_WRECKS;
    if (wreckModel === undefined) throw new Error("no wreck model");
    const world = createWorld(23_18);
    spawnDebrisAt(world, "wreckage", wreckModel, offAxis(1000, 0));
    const facts = npcStepFactsFor(
      {
        dock: laveDockGeometry(),
        npcFlight: realNpcFlightTable(),
        combat: { mounts: DEFAULT_LASER_MOUNTS, debris: debrisFixture() },
      },
      undefined,
    );
    const port = dockingPortOf(layout, 0, facts);
    if (port === undefined) throw new Error("the step facts build no port");

    // Act
    const empty = dockingCorridorIsEmpty(world, port, dockedPlayer(), 0);

    // Assert
    expect(empty).toBe(false);
  });

  it("should be blocked by the player in flight in the cone but not by a docked player", () => {
    // Arrange
    const world = createWorld(23_18);
    const flying: LaunchPlayer = {
      position: offAxis(1000, 0),
      mode: "inFlight",
    };
    const docked: LaunchPlayer = { position: offAxis(1000, 0), mode: "docked" };

    // Act
    const dockedEmpty = dockingCorridorIsEmpty(world, lavePort(0), docked, 0);
    const flyingEmpty = dockingCorridorIsEmpty(world, lavePort(0), flying, 0);

    // Assert
    expect(dockedEmpty).toBe(true);
    expect(flyingEmpty).toBe(false);
  });

  it("should launch past the player at red alert, but still wait for another ship", () => {
    // Arrange
    const world = createWorld(23_18);
    world.station.alert = STATION_ALERT_RED;
    const flying: LaunchPlayer = {
      position: offAxis(1000, 0),
      mode: "inFlight",
    };
    const withShip = createWorld(23_18);
    withShip.station.alert = STATION_ALERT_RED;
    spawnShipAt(withShip, offAxis(1000, 0));

    // Act
    const playerOnly = dockingCorridorIsEmpty(world, lavePort(0), flying, 0);
    const shipToo = dockingCorridorIsEmpty(
      withShip,
      lavePort(0),
      dockedPlayer(),
      0,
    );

    // Assert
    expect(playerOnly).toBe(true);
    expect(shipToo).toBe(false);
  });

  it("should never throw and leave the block absent or a uint32 tick, whatever the ships, the player, the tick and the record", () => {
    fc.assert(
      fc.property(
        fc.array(fc.tuple(fc.double(), fc.double(), fc.double())),
        fc.tuple(fc.double(), fc.double(), fc.double()),
        fc.constantFrom<FlightMode>("docked", "launching", "inFlight", "dead"),
        fc.integer({ min: 0, max: MAX_UINT32 }),
        fc.option(fc.integer({ min: 0, max: MAX_UINT32 }), { nil: undefined }),
        fc.integer({ min: 0, max: STATION_ALERT_RED }),
        (ships, playerAt, mode, tick, blockedUntil, alert) => {
          // Arrange
          const world = createWorld(23_18);
          world.station.alert = alert;
          if (blockedUntil !== undefined) {
            world.station.launchBlockedUntil = blockedUntil;
          }
          for (const [x, y, z] of ships) {
            spawnShipAt(world, offAxis(1000, 0)).position = { x, y, z };
          }
          const [px, py, pz] = playerAt;

          // Act
          const empty = dockingCorridorIsEmpty(
            world,
            lavePort(0),
            { position: { x: px, y: py, z: pz }, mode },
            tick,
          );

          // Assert
          expect(typeof empty).toBe("boolean");
          const block = world.station.launchBlockedUntil;
          if (block !== undefined) {
            expect(Number.isSafeInteger(block)).toBe(true);
            expect(block).toBeGreaterThanOrEqual(0);
            expect(block).toBeLessThanOrEqual(MAX_UINT32);
          }
        },
      ),
    );
  });
});

describe("the launch block and the occupancy wait (D-04, D-08)", () => {
  it("should set the block 6 s ahead on a launch, from tick 0 on", () => {
    // Arrange
    const world = createWorld(23_18);

    // Act
    launched(
      world,
      launchFromStation(world, lavePort(0), dockedPlayer(), traderInit(), 0),
    );

    // Assert
    expect(world.station.launchBlockedUntil).toBe(720);
  });

  it("should make a second launch within 6 s wait for the block's tick", () => {
    // Arrange
    const world = createWorld(23_18);
    launched(
      world,
      launchFromStation(world, lavePort(0), dockedPlayer(), traderInit(), 100),
    );

    // Act
    const second = launchFromStation(
      world,
      lavePort(0),
      dockedPlayer(),
      traderInit(),
      819,
    );

    // Assert
    expect(second).toEqual({ kind: "wait", retryTick: 820 });
    expect(world.store.live).toHaveLength(1);
    expect(world.station.launched).toBe(0);
  });

  it("should wait while a ship sits in the cone, retry 2 s later and launch once the slot is clear", () => {
    // Arrange
    const world = createWorld(23_18);
    const blocker = spawnShipAt(world, offAxis(1000, 0));

    // Act
    const first = launchFromStation(
      world,
      lavePort(0),
      dockedPlayer(),
      traderInit(),
      100,
    );
    const early = launchFromStation(
      world,
      lavePort(0),
      dockedPlayer(),
      traderInit(),
      339,
    );
    blocker.position = offAxis(6000, 0);
    const retried = launchFromStation(
      world,
      lavePort(0),
      dockedPlayer(),
      traderInit(),
      340,
    );

    // Assert
    expect(first).toEqual({ kind: "wait", retryTick: 340 });
    expect(early).toEqual({ kind: "wait", retryTick: 340 });
    expect(retried.kind).toBe("launched");
    expect(world.station.launchBlockedUntil).toBe(340 + 720);
  });

  it("should hold the block at the uint32 bound for a launch near it", () => {
    // Arrange
    const world = createWorld(23_18);

    // Act
    launched(
      world,
      launchFromStation(
        world,
        lavePort(0),
        dockedPlayer(),
        traderInit(),
        MAX_UINT32 - 10,
      ),
    );

    // Assert
    expect(world.station.launchBlockedUntil).toBe(MAX_UINT32);
  });

  it("should make an NPC launch wait for 720 ticks after the player's launch, and go at 720", () => {
    // Arrange: `leaveDock:` into `launchShip:` (`PlayerEntity.m:6467`,
    // `DockEntity.m:846`).
    const world = createWorld(25_14);
    notePlayerLaunch(world, 500);

    // Act
    const early = launchFromStation(
      world,
      lavePort(0),
      dockedPlayer(),
      traderInit(),
      500 + 719,
    );
    const onTime = launchFromStation(
      world,
      lavePort(0),
      dockedPlayer(),
      traderInit(),
      500 + 720,
    );

    // Assert
    expect(early).toEqual({ kind: "wait", retryTick: 500 + 720 });
    expect(onTime.kind).toBe("launched");
  });

  it("should move the block 6 s ahead when the docking stand-in pulls a ship in", () => {
    // Arrange
    const world = createWorld(23_18);
    const player = initFlightState(layout);
    const pose = placeShipInPortFrame(layout, laveDockGeometry(), {
      nosePastPlane: 200,
    });
    const ship = spawnShipAt(world, pose.position);
    ship.orientation = pose.orientation;
    if (ship.ai !== null) {
      setDockInstruction(ship.ai, {
        stage: 9,
        matchRotation: 1,
        speed: 96,
        range: 24,
      });
    }
    player.tick = 5;

    // Act
    stepWorld(world, player, layout, DT, recordingRegistry([]), dockingFacts());

    // Assert
    expect(world.store.get(ship.id)).toBeUndefined();
    expect(world.station.launchBlockedUntil).toBe(5 + 720);
  });
});

/**
 * A launch under way as the other AIs read it (todo
 * 2026-12-02-ai-ship-status-launching-and-exiting): Oolite's
 * `conditionAllEscortsInFlight` (`oolite-priorityai.js:2452-2482`) is false
 * while any ship of the escort group or the group is not `STATUS_IN_FLIGHT`,
 * and `checkScannerWithPredicate` (`:706-724`) skips only a ship that is
 * `STATUS_EXITING_WITCHSPACE`.
 */
describe("a launching ship as the other AIs read it (D-01)", () => {
  it("should hold a mother back while its escort is still launching, and let it go once the launch ended", () => {
    // Arrange
    const world = createWorld(25_14);
    const mother = spawnShipAt(world, offAxis(20_000, 0));
    const escort = launched(
      world,
      launchFromStation(
        world,
        lavePort(0),
        dockedPlayer(),
        { ...traderInit(), ownerId: mother.id },
        0,
      ),
    );

    // Act
    const whileLaunching = conditionAllEscortsInFlight(
      aiContextOf(world, mother),
    );
    if (escort.ai !== null) setLaunchEndTick(escort.ai, 0);
    const afterLaunch = conditionAllEscortsInFlight(aiContextOf(world, mother));

    // Assert
    expect(whileLaunching).toBe(false);
    expect(afterLaunch).toBe(true);
  });

  it("should read the main station of group 3 as active, so a ship of that group never finds all its group in flight", () => {
    // Arrange: `[a_station setStatus:STATUS_ACTIVE]` (`Universe.m:1602`).
    const world = createWorld(25_14);
    ensureStationGroup(world);
    const ship = spawnShipAt(world, offAxis(20_000, 0));
    ship.groupId = STATION_GROUP_ID;

    // Act
    const answer = conditionAllEscortsInFlight(aiContextOf(world, ship));

    // Assert
    expect(answer).toBe(false);
  });

  it("should find a launching ship and the main station in a scan", () => {
    // Arrange
    const world = createWorld(25_14);
    const scanner = spawnShipAt(world, offAxis(20_000, 0));
    const launching = launched(
      world,
      launchFromStation(world, lavePort(0), dockedPlayer(), traderInit(), 0),
    );
    const ctx = aiContextOf(world, scanner);

    // Act
    const found = [launching.id, MAIN_STATION_ID].map((wanted) => {
      setParameter(ctx, "scan", [wanted]);
      return checkScannerWithPredicate(ctx, (_, ship) => ship === wanted);
    });

    // Assert
    expect(found).toEqual([true, true]);
  });
});

/**
 * Tripwire (round-2 R2-M3, round-3 LOW; narrowed by plan 25-14): the main
 * station's queue (`src/sim/world/station-launch.ts`) is the one production
 * caller of `launchFromStation`, and the player's own launch blocks the slot
 * (`notePlayerLaunch`, `PlayerEntity.m:6467`). A second caller must check that
 * it goes through the same block and queue rules first. In comment-stripped
 * `src/**` the occurrences of `launchFromStation(` are its definition in
 * `src/sim/world/departure.ts` and two calls in the queue's file: both release
 * the first queued ship behind `releasePending`'s launch block, one a police
 * or defence launch, the other the repopulator's traffic (plan 26-09).
 */
describe("the launch caller tripwire (plan 25-14)", () => {
  it("should find the station's queue as the one caller of launchFromStation in src, and see its one definition", () => {
    // Arrange
    const files = listFilesUnder("src")
      .filter((path) => path.endsWith(".ts"))
      .map((path) => ({
        path,
        source: readFileSync(join(process.cwd(), path), "utf8"),
      }));

    // Act
    const scan = scanLaunchCallers(files);

    // Assert
    expect(scan.definitions).toEqual([LAUNCH_DEFINITION_FILE]);
    expect(scan.callers, LAUNCH_TRIPWIRE_RULE).toEqual([LAUNCH_CALLER_FILE]);
    expect(scan.calls, LAUNCH_TRIPWIRE_RULE).toBe(2);
  });

  it("should fail on a call inside the stand-in's own file", () => {
    // Arrange
    const source = `export function launchFromStation(world) {}\nfunction stepDepartures(world) { launchFromStation(world); }\n`;

    // Act
    const scan = scanLaunchCallers([{ path: LAUNCH_DEFINITION_FILE, source }]);

    // Assert
    expect(scan.callers).toEqual([LAUNCH_DEFINITION_FILE]);
  });

  it("should fail on a call in any other file, and ignore one in a comment", () => {
    // Arrange
    const call =
      "const result = launchFromStation(world, port, player, init, tick);\n";
    const comment = "// launchFromStation(world, port, player, init, tick)\n";

    // Act
    const called = scanLaunchCallers([
      { path: "src/sim/sim.ts", source: call },
    ]);
    const commented = scanLaunchCallers([
      { path: "src/sim/sim.ts", source: comment },
    ]);

    // Assert
    expect(called.callers).toEqual(["src/sim/sim.ts"]);
    expect(commented.callers).toEqual([]);
  });

  it("should count a second definition outside the stand-in as a caller", () => {
    // Arrange
    const source = "export function launchFromStation() {}\n";

    // Act
    const scan = scanLaunchCallers([{ path: "src/sim/other.ts", source }]);

    // Assert
    expect(scan.callers).toEqual(["src/sim/other.ts"]);
    expect(scan.definitions).toEqual([]);
  });
});

// Helpers

const LAUNCH_DEFINITION_FILE = "src/sim/world/departure.ts";

/** The one production caller of `launchFromStation` (plan 25-14). */
const LAUNCH_CALLER_FILE = "src/sim/world/station-launch.ts";

const LAUNCH_TRIPWIRE_RULE =
  "a second production caller of launchFromStation (Phase 26: the repopulation, the patrol replacement, NPC traffic leaving the station) must go through the station's launch block and queue rules (station-launch.ts, notePlayerLaunch); check that, then update this tripwire";

/**
 * The files of `files` that call `launchFromStation(` on a non-comment line,
 * and the files where its one allowed definition was found. Only
 * `export function launchFromStation(` in the stand-in's file is a
 * definition; every other occurrence is a caller.
 */
function scanLaunchCallers(
  files: readonly { readonly path: string; readonly source: string }[],
): {
  readonly callers: string[];
  readonly definitions: string[];
  readonly calls: number;
} {
  const callers: string[] = [];
  const definitions: string[] = [];
  let calls = 0;
  for (const { path, source } of files) {
    const code = withoutComments(source);
    const occurrences = code.match(/\blaunchFromStation\s*\(/g)?.length ?? 0;
    const defined =
      path === LAUNCH_DEFINITION_FILE
        ? (code.match(/\bexport\s+function\s+launchFromStation\s*\(/g)
            ?.length ?? 0)
        : 0;
    if (defined > 0) definitions.push(path);
    if (occurrences > Math.min(defined, 1)) callers.push(path);
    calls += occurrences - Math.min(defined, 1);
  }
  return { callers, definitions, calls };
}

/** A started AI context for `entity` over a real view of `world`. */
function aiContextOf(world: World, entity: Entity): AiContext {
  const ai = entity.ai;
  if (ai === null) throw new Error("the ship has no AI");
  if (!isStarted(ai)) writeConstructorState(ai, 7_200);
  const player = initFlightState(layout);
  return {
    self: entity.id,
    view: createWorldView(world, player, layout),
    ctl: createShipControl(world, entity.id, player.tick),
    ai,
    random: () => 0.5,
  };
}

function dockedPlayer(): LaunchPlayer {
  return { position: layout.station.position, mode: "docked" };
}

function degrees(value: number): number {
  return (value * Math.PI) / 180;
}

/** A point `distance` from the port entrance at `angle` off the launch axis, toward the port's right. */
function offAxis(distance: number, angle: number): Vec3 {
  const frame = portFrame(layout, 0);
  const direction = rotate(
    axisAngle(frame.j.x, frame.j.y, frame.j.z, -angle),
    frame.k,
  );
  const point = add(frame.origin, scale(direction, distance));
  const tilt = dot(sub(point, frame.origin), frame.k) / distance;
  if (Math.abs(tilt - Math.cos(angle)) > 1e-9) {
    throw new Error("offAxis: the point is not at the asked angle");
  }
  return point;
}

function spawnShipAt(world: World, position: Vec3): Entity {
  const result = spawnEntity(
    world,
    { ...traderInit(), position, ai: createPriorityAi("test", 1_000_000_000) },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

/** The Lave port with the trader's mass in the flight table set to `mass` kg. */
function portWithTraderMass(mass: number): DockingPort {
  const port = lavePort(0);
  const flight = port.flight?.map((row) =>
    row.specKey === TRADER ? { ...row, mass } : row,
  );
  return { ...port, flight };
}

/** The first tick past the launch delay from `launchTick`, by Oolite's strict float64 test. */
function launchEndTick(launchTick: number): number {
  let tick = launchTick + 1;
  while (!(tick / 120 > launchTick / 120 + LAUNCH_DELAY_S)) tick += 1;
  return tick;
}

function lavePort(stationAngle: number): DockingPort {
  const port = dockingPortOf(layout, stationAngle, dockingFacts());
  if (port === undefined) throw new Error("the Lave port facts are incomplete");
  return port;
}

/** The Lave port at station angle 0 with the sim tests' debris content. */
function lavePortWithDebris(): DockingPort {
  const port = dockingPortOf(layout, 0, {
    ...dockingFacts(),
    debris: debrisFixture(),
  });
  if (port === undefined) throw new Error("the Lave port facts are incomplete");
  return port;
}

/**
 * A debris piece of `model` at `position`: at the model's own radius, or
 * scaled so that its mass is `massKg` (the mass goes with the cube of the
 * radius, `Universe.m:5505`).
 */
function spawnDebrisAt(
  world: World,
  kind: "cargo" | "wreckage",
  model: DebrisModel,
  position: Vec3,
  massKg?: number,
): Entity {
  const radius =
    massKg === undefined
      ? model.radius
      : model.radius * Math.cbrt(massKg / model.mass);
  const result = spawnEntity(
    world,
    {
      kind,
      specKey: model.key,
      scanClass: kind === "cargo" ? "CLASS_CARGO" : "CLASS_NO_DRAW",
      position,
      orientation: { w: 1, x: 0, y: 0, z: 0 },
      radius,
      speed: 0,
      ai: null,
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

function traderInit(): SpawnInit {
  return {
    kind: "ship",
    specKey: TRADER,
    scanClass: "CLASS_NEUTRAL",
    position: vec(0, 0, 0),
    orientation: { w: 1, x: 0, y: 0, z: 0 },
    radius: TRADER_RADIUS,
    ai: createPriorityAi("test", 0),
  };
}

function traderBox(): { readonly min: Vec3; readonly max: Vec3 } {
  const hull = npcHullBoxes().get(TRADER);
  if (hull === undefined) throw new Error("no trader box");
  return hull.boundingBox;
}

function launched(world: World, result: LaunchResult): Entity {
  if (result.kind !== "launched") {
    throw new Error(`launch failed: ${JSON.stringify(result)}`);
  }
  const ship = world.store.get(result.id);
  if (ship === undefined) throw new Error("the launched ship is not live");
  return ship;
}

function forwardOf(ship: Entity): Vec3 {
  return rotate(ship.orientation, vec(0, 0, -1));
}

function upOf(ship: Entity): Vec3 {
  return rotate(ship.orientation, vec(0, 1, 0));
}

function rightOf(ship: Entity): Vec3 {
  return rotate(ship.orientation, vec(1, 0, 0));
}

function portBoxOf(
  ship: Entity,
  angle: number,
): { readonly min: Vec3; readonly max: Vec3 } {
  const geometry = laveDockGeometry();
  return dockSnapshot(
    layout,
    ship,
    { ...geometry, ship: wegoliteShipBox(traderBox()) },
    angle,
  ).box;
}

function distanceFromStation(position: Vec3): number {
  const gap = sub(position, layout.station.position);
  return Math.sqrt(dot(gap, gap));
}

interface LogEntry {
  readonly tick: number;
  readonly what: string;
  readonly a?: EntityId;
}

/** A recording priority module over a test tree, under the priority key. */
function recordingRegistry(log: LogEntry[]): AiRegistry {
  const inner = makePriorityAi({
    trees: { test: [{ behaviour: () => undefined }] },
    treeStarts: {
      test: (ctx) => {
        setPriorities(ctx, "test");
      },
    },
    handlerSets: {},
    responses: {},
  });
  const recording: AiModule = {
    think: (ctx: AiContext): void => {
      log.push({ tick: ctx.view.tick, what: "think" });
      inner.think(ctx);
    },
    onEvent: (ctx: AiContext, event: AiEvent): void => {
      log.push({
        tick: ctx.view.tick,
        what: event.name,
        ...(event.a === undefined ? {} : { a: event.a }),
      });
      inner.onEvent?.(ctx, event);
    },
    drainAfterThink: true,
  };
  return { priority: recording };
}

interface LaunchSample {
  readonly ship: Entity;
  readonly angle: number;
}

/** A trader launched at tick 0 from the Lave Coriolis, stepped by the real world step. */
function launchRun(): {
  readonly world: World;
  readonly log: LogEntry[];
  readonly ship: () => Entity;
  readonly step: () => void;
  readonly stepTo: (tick: number) => void;
  readonly untilLaunchEnd: () => LaunchSample[];
  readonly thinks: () => number[];
} {
  const world = createWorld(23_18);
  const player: FlightState = initFlightState(layout);
  player.tick = 0;
  player.stationAngle = 0;
  const log: LogEntry[] = [];
  const registry = recordingRegistry(log);
  const facts = dockingFacts();
  const id = launched(
    world,
    launchFromStation(world, lavePort(0), dockedPlayer(), traderInit(), 0),
  ).id;
  const ship = (): Entity => {
    const entity = world.store.get(id);
    if (entity === undefined) throw new Error("the ship is gone");
    return entity;
  };
  const step = (): void => {
    player.tick += 1;
    player.stationAngle += layout.stationRollRadPerSec * DT;
    stepWorld(world, player, layout, DT, registry, facts);
  };
  const end = launchEndTick(0);
  return {
    world,
    log,
    ship,
    step,
    stepTo: (tick) => {
      while (player.tick < tick) step();
    },
    untilLaunchEnd: () => {
      const samples: LaunchSample[] = [];
      while (player.tick < end - 1) {
        step();
        const entity = ship();
        samples.push({
          ship: {
            ...entity,
            position: { ...entity.position },
            orientation: { ...entity.orientation },
          },
          angle: player.stationAngle,
        });
      }
      return samples;
    },
    thinks: () => log.filter((e) => e.what === "think").map((e) => e.tick),
  };
}
