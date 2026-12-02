// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The docking branches of the native steering (plan 23-17, D-01):
 * `trackDestination:retreat:` with `we_are_docking` and
 * `docking_match_rotation` (`ShipEntity.m:9455`, `:9466`, `:9568-9575`),
 * `rollToMatchUp:rotating:` (`:9577-9600`) and the docking parts of
 * `behaviour_fly_to_destination:` (`:5059`, `:5088-5093`, `:5101-5115`), then
 * a whole docking from 5 km out through `stepWorld` and the D-01 stand-in.
 *
 * Expected values are computed from the C's formulas with the test's own
 * inputs, never by running the port.
 */

import { describe, expect, it } from "vitest";

import { createPriorityAi } from "../../../src/sim/ai/priority.js";
import {
  dockInstruction,
  setDockInstruction,
} from "../../../src/sim/ai/priority/state.js";
import type { AiContext } from "../../../src/sim/ai/types.js";
import {
  shipIsInDockingCorridor,
  wegoliteShipBox,
} from "../../../src/sim/dock/corridor.js";
import { portFrame } from "../../../src/sim/dock/port-frame.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import { add, dot, rotate, scale, sub, vec } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import { behaviourFlyToDestination } from "../../../src/sim/npc/behaviours/fly-to-destination.js";
import type {
  DockingSteer,
  SteerContext,
} from "../../../src/sim/npc/dispatch.js";
import { proximityAlertFor } from "../../../src/sim/npc/proximity.js";
import { statsFor } from "../../../src/sim/npc/stats.js";
import { DT } from "../../../src/sim/time.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import { MAIN_STATION_ID } from "../../../src/sim/world/ids.js";
import { stepWorld } from "../../../src/sim/world/step.js";
import type { AiRegistry } from "../../../src/sim/world/step.js";
import { createWorldView } from "../../../src/sim/world/view-impl.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { laveDockGeometry } from "../../helpers/dock-pose.js";
import { dockingFacts, npcHullBoxes } from "../../helpers/docking-port.js";
import { laveFixture } from "../../helpers/lave.js";
import { realNpcFlightTable } from "../../helpers/npc-flight.js";

const { layout } = laveFixture();
const TRADER = "cobra3-trader";
const TRADER_RADIUS = 72.69734954833984;
const STATS = statsFor(realNpcFlightTable(), TRADER);
/** `MAX_COS` (`ShipEntity.h`). */
const MAX_COS = 0.995;

describe("trackDestination while docking (ShipEntity.m:9455-9575)", () => {
  it("should roll toward the port's up vector at the station's rate when matching rotation on course", () => {
    // Arrange
    const theta = 0.5;
    const ship = shipAt(vec(0, 0, 0));
    aim(ship, vec(0, 0, -1000), 6);
    const docking = dockingAt(theta, { matchRotation: true });

    // Act
    behaviourFlyToDestination(ship, contextFor(ship, docking));

    // Assert
    expect(ship.steer.stickRoll).toBeCloseTo(
      rollToMatchUp(Math.cos(theta), Math.sin(theta), docking.stationRoll),
      12,
    );
  });

  it("should take the shorter way round when the port's up points below the ship's", () => {
    // Arrange
    const theta = 2.5;
    const ship = shipAt(vec(0, 0, 0));
    aim(ship, vec(0, 0, -1000), 6);
    const docking = dockingAt(theta, { matchRotation: true });

    // Act
    behaviourFlyToDestination(ship, contextFor(ship, docking));

    // Assert
    expect(ship.steer.stickRoll).toBeCloseTo(
      rollToMatchUp(Math.cos(theta), Math.sin(theta), docking.stationRoll),
      12,
    );
  });

  it("should leave the roll alone on course when the instruction does not match rotation", () => {
    // Arrange
    const ship = shipAt(vec(0, 0, 0));
    aim(ship, vec(0, 0, -1000), 6);

    // Act
    behaviourFlyToDestination(
      ship,
      contextFor(ship, dockingAt(0.5, { matchRotation: false })),
    );

    // Assert
    expect(ship.steer.stickRoll).toBe(0);
    expect(ship.steer.stickPitch).toBe(0);
  });

  it("should aim inside a quarter of the range sphere while docking (precision 0.25, :9466)", () => {
    // Arrange: 100 m away, range 50, 23 degrees off the nose. Not docking,
    // max_cos = sqrt(1 - 0.9025 / 4) = 0.880 and the ship is on course;
    // docking, max_cos = sqrt(1 - 0.25 / 4) = 0.968 and it is not.
    const cosine = 0.92;
    const sine = Math.sqrt(1 - cosine * cosine);
    const destination = vec(100 * sine, 0, -100 * cosine);
    const free = shipAt(vec(0, 0, 0));
    aim(free, destination, 50);
    const docking = shipAt(vec(0, 0, 0));
    aim(docking, destination, 50);

    // Act
    behaviourFlyToDestination(free, contextFor(free));
    behaviourFlyToDestination(
      docking,
      contextFor(docking, dockingAt(0, { matchRotation: false })),
    );

    // Assert
    expect(free.steer.stickPitch).toBe(0);
    expect(docking.steer.stickPitch).toBe(0.01);
  });
});

describe("behaviourFlyToDestination while docking (ShipEntity.m:5049-5115)", () => {
  it("should hold 0.1 m/s from stage 7 while the roll is not matched", () => {
    // Arrange
    const ship = shipAt(vec(0, 0, 0));
    aim(ship, vec(0, 0, -1000), 6);
    ship.nav.desiredSpeed = 50;

    // Act
    behaviourFlyToDestination(
      ship,
      contextFor(ship, dockingAt(0.5, { stage: 7 })),
    );

    // Assert
    expect(ship.nav.desiredSpeed).toBe(0.1);
  });

  it("should take the instruction's speed again once the roll is matched after a pause", () => {
    // Arrange
    const ship = shipAt(vec(0, 0, 0));
    aim(ship, vec(0, 0, -1000), 6);
    ship.nav.desiredSpeed = 0.1;

    // Act: upside down matches as well (`rollMatch > -MAX_COS` fails).
    behaviourFlyToDestination(
      ship,
      contextFor(ship, dockingAt(Math.PI, { stage: 7 })),
    );

    // Assert
    expect(ship.nav.desiredSpeed).toBe(128);
  });

  it("should not pause before stage 7", () => {
    // Arrange
    const ship = shipAt(vec(0, 0, 0));
    aim(ship, vec(0, 0, -1000), 6);
    ship.nav.desiredSpeed = 50;

    // Act
    behaviourFlyToDestination(
      ship,
      contextFor(ship, dockingAt(0.5, { stage: 6 })),
    );

    // Assert
    expect(ship.nav.desiredSpeed).toBe(50);
  });

  it("should keep flying, not idle, at the desired range while matching rotation (:5059)", () => {
    // Arrange
    const ship = shipAt(vec(0, 0, 0));
    aim(ship, vec(0, 0, -3), 6);
    ship.nav.desiredSpeed = 96;
    const events: string[] = [];

    // Act
    behaviourFlyToDestination(
      ship,
      contextFor(ship, dockingAt(0, { matchRotation: true }), events),
    );

    // Assert
    expect(events).toEqual(["shipAchievedDesiredRange"]);
    expect(ship.nav.behaviour).toBe("FLY_TO_DESTINATION");
    expect(ship.nav.desiredSpeed).toBe(96);
  });

  it("should slow down later while docking: the turn-speed floor drops tenfold (:5088-5093)", () => {
    // Arrange: 10 m/s, 0.5 m beyond a 10 m range, straight ahead. The ETA
    // (1.5 / 5.1 s) is below the slowdown time (10 / 30 s); not docking the
    // floor is 300 x 0.05 x 1 x 2 = 30 m/s, docking 3 m/s.
    const free = shipAt(vec(0, 0, 0), 10);
    aim(free, vec(0, 0, -10.5), 10);
    free.nav.desiredSpeed = 10;
    const docking = shipAt(vec(0, 0, 0), 10);
    aim(docking, vec(0, 0, -10.5), 10);
    docking.nav.desiredSpeed = 10;

    // Act
    behaviourFlyToDestination(free, contextFor(free));
    behaviourFlyToDestination(
      docking,
      contextFor(docking, dockingAt(0, { matchRotation: false })),
    );

    // Assert
    expect(free.nav.desiredSpeed).toBe(10);
    expect(docking.nav.desiredSpeed).toBe(5);
  });
});

describe("proximityAlertFor while docking (ShipEntity.m:6112)", () => {
  it("should ignore the station for a ship holding docking instructions, and nothing else", () => {
    // Arrange
    const world = createWorld(1);
    const docking = spawnTrader(world, vec(0, 0, 0));
    const free = spawnTrader(world, vec(0, 0, 0));
    if (docking.ai === null) throw new Error("no AI");
    setDockInstruction(docking.ai, {
      stage: 6,
      matchRotation: 1,
      speed: 128,
      range: 4,
    });
    const station = {
      id: MAIN_STATION_ID,
      position: vec(0, 0, -500),
      radius: 1000,
    };
    const rock = { id: 99, position: vec(0, 0, -100), radius: 50 };

    // Act
    proximityAlertFor(
      docking,
      STATS.maxFlightSpeed,
      station,
      1e9,
      () => undefined,
    );
    proximityAlertFor(
      free,
      STATS.maxFlightSpeed,
      station,
      1e9,
      () => undefined,
    );
    const ignored = docking.steer.proximityAlert;
    proximityAlertFor(
      docking,
      STATS.maxFlightSpeed,
      rock,
      1e9,
      () => undefined,
    );

    // Assert
    expect(ignored).toBe(0);
    expect(free.steer.proximityAlert).toBe(MAIN_STATION_ID);
    expect(docking.steer.proximityAlert).toBe(99);
  });
});

describe("a docking from 5 km out (D-01, WORLD-09)", () => {
  it("should fly the stages, match the station's roll and be retired as docked without touching the hull", () => {
    // Arrange
    const world = createWorld(7);
    const frame = portFrame(layout, 0);
    const start = add(
      add(frame.origin, scale(frame.k, 5000)),
      scale(frame.i, 400),
    );
    const ship = spawnTrader(world, start, 0);
    const player = initFlightState(layout);
    const facts = dockingFacts();
    const box = wegoliteShipBox(
      npcHullBoxes().get(TRADER)?.boundingBox ?? { min: start, max: start },
    );
    const stages = new Set<number>();
    let contact = false;
    let retiredAt = 0;
    let lastRollMatch = 0;

    // Act
    for (let tick = 1; tick <= 120 * 300 && retiredAt === 0; tick += 1) {
      player.tick = tick;
      player.stationAngle += layout.stationRollRadPerSec * DT;
      const events = stepWorld(
        world,
        player,
        layout,
        DT,
        dockingRegistry(),
        facts,
      );
      if (events.some((e) => e.kind === "entityRemoved" && e.id === ship.id)) {
        retiredAt = tick;
        break;
      }
      const stage = ship.ai === null ? null : dockInstruction(ship.ai);
      if (stage !== null) stages.add(stage.stage);
      // The Cobra is wider than tall and the Coriolis slot taller than wide,
      // so the port's up for it is the port's right (DockEntity.m:563-572).
      const portUp = portFrame(layout, player.stationAngle).i;
      lastRollMatch = Math.abs(
        dot(portUp, rotate(ship.orientation, vec(0, 1, 0))),
      );
      // The collision stage tests the hulls only when the spheres overlap and
      // the ship is not in the docking corridor (CollisionRegion.m:327-340).
      const gap = sub(ship.position, layout.station.position);
      const touching =
        Math.sqrt(dot(gap, gap)) < layout.station.radius + ship.radius;
      if (
        touching &&
        !shipIsInDockingCorridor(
          layout,
          player.stationAngle,
          laveDockGeometry(),
          ship,
          box,
          false,
        )
      ) {
        contact = true;
      }
    }

    // Assert
    expect(retiredAt).toBeGreaterThan(0);
    expect(world.store.get(ship.id)).toBeUndefined();
    expect(contact).toBe(false);
    expect(lastRollMatch).toBeGreaterThanOrEqual(MAX_COS);
    expect([...stages].filter((s) => s > 0).sort()).toEqual([4, 5, 6, 7, 8, 9]);
  });
});

// Helpers

/**
 * `rollToMatchUp:rotating:` for an NPC (`ShipEntity.m:9577-9600`) from the
 * cosine and sine of the port's up against the ship's up and right.
 */
function rollToMatchUp(
  cosine: number,
  sine: number,
  stationRoll: number,
): number {
  const matchRoll = -stationRoll;
  let cosTheta = cosine;
  let sinTheta = -sine;
  if (cosTheta < 0) {
    cosTheta = -cosTheta;
    sinTheta = -sinTheta;
  }
  return sinTheta > 0
    ? cosTheta * cosTheta * matchRoll +
        sinTheta * sinTheta * STATS.maxFlightRoll
    : cosTheta * cosTheta * matchRoll -
        sinTheta * sinTheta * STATS.maxFlightRoll;
}

/**
 * The docking facts of a ship whose up (+Y, right +X with the identity
 * orientation) is `theta` from the port's up: the port's up is
 * `(sin theta, cos theta, 0)`.
 */
function dockingAt(
  theta: number,
  options: { readonly stage?: number; readonly matchRotation?: boolean } = {},
): DockingSteer {
  return {
    dockingStage: options.stage ?? 6,
    matchRotation: options.matchRotation ?? true,
    speed: 128,
    portUp: vec(Math.sin(theta), Math.cos(theta), 0),
    stationRoll: 0.3,
  };
}

function shipAt(position: Vec3, speed = 0): Entity {
  return spawnTrader(createWorld(1), position, speed);
}

function spawnTrader(world: World, position: Vec3, speed = 0): Entity {
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey: TRADER,
      scanClass: "CLASS_NEUTRAL",
      position,
      orientation: { w: 1, x: 0, y: 0, z: 0 },
      radius: TRADER_RADIUS,
      speed,
      ai: createPriorityAi("trader", 0),
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

function aim(ship: Entity, destination: Vec3, range: number): void {
  ship.nav.behaviour = "FLY_TO_DESTINATION";
  ship.nav.destination = destination;
  ship.nav.desiredRange = range;
}

function contextFor(
  ship: Entity,
  docking?: DockingSteer,
  events: string[] = [],
): SteerContext {
  const world = createWorld(1);
  const player = initFlightState(layout);
  void ship;
  return {
    view: createWorldView(world, player, layout),
    stats: STATS,
    dt: DT,
    draw: () => 0,
    emit: (event) => {
      events.push(event.name);
    },
    ...(docking === undefined ? {} : { docking }),
  };
}

/**
 * A module that asks for docking instructions on each wake and flies to range
 * of the answer, as `behaviourDockWithStation` does (`oolite-priorityai.js:
 * 2953-3013`), and wakes again when the range is achieved
 * (`responseComponent_docking_shipAchievedDesiredRange`, `:6048-6058`).
 */
function dockingRegistry(): AiRegistry {
  const think = (ctx: AiContext): void => {
    ctx.ai.nextThinkTick = 4_294_967_295;
    const answer = ctx.ctl.requestDockingInstructions(
      ctx.self,
      MAIN_STATION_ID,
    );
    ctx.ctl.perform(
      ctx.self,
      answer === null ? "IDLE" : "FLY_RANGE_FROM_DESTINATION",
    );
  };
  return {
    priority: {
      think,
      onEvent: (ctx, event) => {
        if (event.name === "shipAchievedDesiredRange")
          ctx.ctl.scheduleWake(ctx.self, 1);
      },
    },
  };
}
