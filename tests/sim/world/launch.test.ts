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

import { describe, expect, it } from "vitest";

import { setPriorities } from "../../../src/sim/ai/priority/engine.js";
import { makePriorityAi } from "../../../src/sim/ai/priority/engine.js";
import {
  isStarted,
  primaryAggressor,
} from "../../../src/sim/ai/priority/state.js";
import { createPriorityAi } from "../../../src/sim/ai/priority.js";
import type {
  AiContext,
  AiEvent,
  AiModule,
} from "../../../src/sim/ai/types.js";
import {
  dockSnapshot,
  shipIsInDockingCorridor,
  wegoliteShipBox,
} from "../../../src/sim/dock/corridor.js";
import { portFrame } from "../../../src/sim/dock/port-frame.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import { dot, rotate, sub, vec } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import { DT } from "../../../src/sim/time.js";
import {
  dockingPortOf,
  launchFromStation,
} from "../../../src/sim/world/departure.js";
import type {
  DockingPort,
  LaunchResult,
} from "../../../src/sim/world/departure.js";
import type { Entity, SpawnInit } from "../../../src/sim/world/entity.js";
import type { EntityId } from "../../../src/sim/world/ids.js";
import { MAIN_STATION_ID } from "../../../src/sim/world/ids.js";
import { stepWorld } from "../../../src/sim/world/step.js";
import type { AiRegistry } from "../../../src/sim/world/step.js";
import {
  createStationRecord,
  createWorld,
  postAiEvent,
} from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { laveDockGeometry } from "../../helpers/dock-pose.js";
import { dockingFacts, npcHullBoxes } from "../../helpers/docking-port.js";
import { laveFixture } from "../../helpers/lave.js";

const { layout } = laveFixture();
const TRADER = "cobra3-trader";
const TRADER_RADIUS = 72.69734954833984;
/** Half the trader's `maxFlightSpeed` of 300 (`DockEntity.m:811`). */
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
      launchFromStation(world, lavePort(0), traderInit(), 0),
    );

    // Assert
    expect(ship.position).toEqual(frame.origin);
    expect(dot(forwardOf(ship), frame.k)).toBeCloseTo(1, 12);
    expect(ship.speed).toBe(LAUNCH_SPEED);
    expect(ship.nav.desiredSpeed).toBe(LAUNCH_SPEED);
    expect(world.station.launched).toBe(1);
  });

  it("should start the ship inside the slot, its tail in the tunnel and its hull in the lane", () => {
    // Arrange
    const world = createWorld(23_18);

    // Act
    const ship = launched(
      world,
      launchFromStation(world, lavePort(0), traderInit(), 0),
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
      launchFromStation(world, lavePort(0), traderInit(), 0),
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
      launchFromStation(world, lavePort(angle), traderInit(), 0),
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
    const testPilot = {
      aiKey: "test-pilot",
      params: {},
      wakeTick: 0,
      nextThinkTick: 0,
    };

    // Act
    const result = launchFromStation(
      world,
      lavePort(0),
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

// Helpers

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
    launchFromStation(world, lavePort(0), traderInit(), 0),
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
