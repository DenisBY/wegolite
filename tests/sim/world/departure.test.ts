// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The docking half of the WORLD-09 stand-in (plan 23-17, D-01): the station's
 * answers to a docking request and the 90 % pull-in through `retireShip`.
 *
 * Expected values come from Oolite (`DockEntity.m` at pin 7437f22): the
 * pre-queue answers of `:268-292`, the on-axis stage table of `:405-416`
 * (distances {9, 7, 5, 3, 1, -1} port depths, speeds {128, 96, 128, 128, 96,
 * 96}, ranges {6, 4, 4, 6, 12, 24}, roll matching from stage 6), the stage
 * advance within `2 x range + collision_radius` (`:328-331`), and the Lave
 * Coriolis port depth of 250 m (`dock-port.json`). The capture tick comes from
 * `classifyCorridor` on the pose of a twin ship that holds no instruction.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { createPriorityAi } from "../../../src/sim/ai/priority.js";
import {
  dockInstruction,
  setDockInstruction,
} from "../../../src/sim/ai/priority/state.js";
import type { DockInstruction } from "../../../src/sim/ai/priority/state.js";
import type { AiEvent } from "../../../src/sim/ai/types.js";
import {
  apertureHalfExtents,
  classifyCorridor,
  dockSnapshot,
  wegoliteShipBox,
} from "../../../src/sim/dock/corridor.js";
import { portFrame } from "../../../src/sim/dock/port-frame.js";
import type { SimEvent } from "../../../src/sim/events.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import { add, dot, scale, sub } from "../../../src/sim/math.js";
import type { Quat, Vec3 } from "../../../src/sim/math.js";
import { DT } from "../../../src/sim/time.js";
import { createShipControl } from "../../../src/sim/world/control-impl.js";
import type { DockingInstructions } from "../../../src/sim/world/control.js";
import { dockingPortOf } from "../../../src/sim/world/departure.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import { MAIN_STATION_ID } from "../../../src/sim/world/ids.js";
import { stepWorld } from "../../../src/sim/world/step.js";
import type { AiRegistry } from "../../../src/sim/world/step.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import {
  laveDockGeometry,
  placeShipInPortFrame,
} from "../../helpers/dock-pose.js";
import { dockingFacts, npcHullBoxes } from "../../helpers/docking-port.js";
import { laveFixture } from "../../helpers/lave.js";

const { layout } = laveFixture();
const FRAME = portFrame(layout, 0);
const DOCK = FRAME.origin;
const K = FRAME.k;
const DEPTH = 250;

/** The Cobra Mk III trader's compiled collision radius and speed (`ships-npc.json`). */
const TRADER = "cobra3-trader";
const TRADER_RADIUS = 72.69734954833984;
const TRADER_MAX_SPEED = 300;

function along(distance: number, lateral = 0): Vec3 {
  return add(add(DOCK, scale(K, distance)), scale(FRAME.i, lateral));
}

function spawnTrader(
  world: World,
  position: Vec3,
  options: {
    specKey?: string;
    radius?: number;
    orientation?: Quat;
    speed?: number;
  } = {},
): Entity {
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey: options.specKey ?? TRADER,
      scanClass: "CLASS_NEUTRAL",
      position,
      orientation: options.orientation ?? { w: 1, x: 0, y: 0, z: 0 },
      radius: options.radius ?? TRADER_RADIUS,
      speed: options.speed ?? 0,
      ai: createPriorityAi("trader", 1_000_000_000),
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

function requestFrom(world: World, ship: Entity): DockingInstructions | null {
  const port = dockingPortOf(layout, 0, dockingFacts());
  if (port === undefined) throw new Error("the Lave port facts are incomplete");
  return createShipControl(
    world,
    ship.id,
    0,
    undefined,
    port,
  ).requestDockingInstructions(ship.id, MAIN_STATION_ID);
}

function held(ship: Entity): DockInstruction | null {
  if (ship.ai === null) throw new Error("the ship has no AI");
  return dockInstruction(ship.ai);
}

/** Distance of `point` out from the dock mouth along the launch axis. */
function axial(point: Vec3): number {
  return dot(sub(point, DOCK), K);
}

describe("the station's pre-queue answers (DockEntity.m:268-292)", () => {
  it("answers APPROACH to the dock without listing a ship beyond scanner range, and again beyond 12.5 km", () => {
    const world = createWorld(1);
    const ship = spawnTrader(world, along(30_000));

    const far = requestFrom(world, ship);
    expect(far).toEqual({
      aiMessage: "APPROACH",
      destination: DOCK,
      speed: TRADER_MAX_SPEED,
      range: 10_000,
      matchRotation: false,
      dockingStage: -1,
    });

    // Still unlisted, so the pre-queue checks run again: beyond 12.5 km.
    ship.position = along(20_000);
    expect(requestFrom(world, ship)).toMatchObject({
      aiMessage: "APPROACH",
      range: 10_000,
      dockingStage: -1,
    });

    // Listed by that answer: the next request goes to stage 4, 9 depths out.
    ship.position = along(5_000);
    const stage4 = requestFrom(world, ship);
    expect(stage4?.aiMessage).toBe("APPROACH_COORDINATES");
    expect(stage4?.dockingStage).toBe(4);
    expect(axial(stage4?.destination ?? DOCK)).toBeCloseTo(9 * DEPTH, 6);
  });

  it("answers BACK_OFF inside 1000 m plus both radii, then the first stage on the next request", () => {
    const world = createWorld(1);
    const backOff = 1000 + layout.station.radius + TRADER_RADIUS;
    const ship = spawnTrader(world, along(backOff - 1));

    expect(requestFrom(world, ship)).toEqual({
      aiMessage: "BACK_OFF",
      destination: DOCK,
      speed: TRADER_MAX_SPEED,
      range: 5_000,
      matchRotation: false,
      dockingStage: -1,
    });
    // Oolite listed the ship before answering BACK_OFF (`:277`).
    expect(requestFrom(world, ship)).toMatchObject({
      aiMessage: "APPROACH_COORDINATES",
      dockingStage: 4,
      speed: 128,
      range: 6,
    });
  });

  it("sends a ship behind the station to the side point, station radius plus 5 km from the dock", () => {
    const world = createWorld(1);
    const position = add(
      sub(layout.station.position, scale(K, 6_000)),
      scale(FRAME.j, 2_000),
    );
    const ship = spawnTrader(world, position);

    const side = requestFrom(world, ship);

    // The side of the station the ship is on: its offset from the dock
    // without the launch-axis component.
    const delta = sub(position, DOCK);
    const lateral = sub(delta, scale(K, dot(delta, K)));
    const unitLateral = scale(lateral, 1 / Math.sqrt(dot(lateral, lateral)));
    const expected = add(
      DOCK,
      scale(unitLateral, layout.station.radius + 5_000),
    );
    expect(side?.aiMessage).toBe("APPROACH");
    expect(side?.range).toBe(1_000);
    expect(side?.dockingStage).toBe(-1);
    const destination = side?.destination ?? DOCK;
    expect(destination.x).toBeCloseTo(expected.x, 6);
    expect(destination.y).toBeCloseTo(expected.y, 6);
    expect(destination.z).toBeCloseTo(expected.z, 6);
  });

  it("answers nothing and writes nothing beyond 2.5 scanner ranges of the station when no instruction is held", () => {
    const world = createWorld(1);
    const ship = spawnTrader(world, along(70_000));
    const before = structuredClone(ship);

    expect(requestFrom(world, ship)).toBeNull();
    expect(ship).toEqual(before);
  });
});

describe("the on-axis stages (DockEntity.m:403-416, 328-388)", () => {
  /** Take a ship listed at stage 4, then walk it to each stage point and ask. */
  function walk(): DockingInstructions[] {
    const world = createWorld(1);
    const ship = spawnTrader(world, along(5_000));
    const answers: DockingInstructions[] = [];
    let answer = requestFrom(world, ship);
    while (answer !== null && answers.length < 10) {
      answers.push(answer);
      ship.position = answer.destination;
      answer = requestFrom(world, ship);
    }
    return answers;
  }

  it("hands out Oolite's stages 4 to 9 on the slot axis with Oolite's speeds, ranges and roll matching", () => {
    const answers = walk();
    expect(
      answers.map((a) => ({
        stage: a.dockingStage,
        speed: a.speed,
        range: a.range,
        match: a.matchRotation,
      })),
    ).toEqual([
      // The first answer is the not-yet-reached stage 4 (match NO, `:337`).
      { stage: 4, speed: 128, range: 6, match: false },
      { stage: 5, speed: 96, range: 4, match: false },
      { stage: 6, speed: 128, range: 4, match: true },
      { stage: 7, speed: 128, range: 6, match: true },
      { stage: 8, speed: 96, range: 12, match: true },
      { stage: 9, speed: 96, range: 24, match: true },
    ]);
  });

  it("puts every stage point on the axis at whole port depths, never adding port_corridor (`:457-461` before `:489-491`)", () => {
    const answers = walk();
    const expected = [9, 7, 5, 3, 1, -1].map((d) => d * DEPTH);
    answers.forEach((a, index) => {
      expect(axial(a.destination)).toBeCloseTo(expected[index] ?? NaN, 6);
      const off = sub(sub(a.destination, DOCK), scale(K, axial(a.destination)));
      expect(Math.sqrt(dot(off, off))).toBeLessThan(1e-6);
    });
  });

  it("drops the instruction and answers nothing once the last stage is reached", () => {
    const world = createWorld(1);
    const ship = spawnTrader(world, along(5_000));
    let answer = requestFrom(world, ship);
    while (answer !== null && answer.dockingStage !== 9) {
      ship.position = answer.destination;
      answer = requestFrom(world, ship);
    }
    expect(held(ship)?.stage).toBe(9);
    ship.position = along(-DEPTH);

    expect(requestFrom(world, ship)).toBeNull();
    expect(held(ship)).toBeNull();
  });

  it("advances a stage within 2 x range + radius of its point, and not 2 m further out", () => {
    const reach = 2 * 6 + TRADER_RADIUS;
    for (const [offset, stage, distance] of [
      [reach - 1, 5, 7],
      [reach + 1, 4, 9],
    ] as const) {
      const world = createWorld(1);
      const ship = spawnTrader(world, along(5_000));
      expect(requestFrom(world, ship)?.dockingStage).toBe(4);
      ship.position = along(9 * DEPTH, offset);

      const answer = requestFrom(world, ship);

      expect(answer?.dockingStage).toBe(stage);
      expect(axial(answer?.destination ?? DOCK)).toBeCloseTo(
        distance * DEPTH,
        6,
      );
    }
  });

  it("makes the ship recall the answer: destination, range, speed at most its maximum, the station as target", () => {
    const world = createWorld(1);
    // The shuttle's maximum, 80 m/s, is below stage 4's 128.
    const ship = spawnTrader(world, along(5_000), {
      specKey: "shuttle",
      radius: 22.7517147064209,
    });

    const answer = requestFrom(world, ship);

    expect(answer?.speed).toBe(128);
    expect(ship.nav.destination).toEqual(answer?.destination);
    expect(ship.nav.desiredRange).toBe(6);
    expect(ship.nav.desiredSpeed).toBe(80);
    expect(ship.nav.targetId).toBe(MAIN_STATION_ID);
    expect(held(ship)).toEqual({
      stage: 4,
      matchRotation: 0,
      speed: 128,
      range: 6,
    });
  });
});

describe("the pull-in at 90 % (DockEntity.m:766-783, retireShip)", () => {
  /** A trader in the lane, nose 30 m short of the mouth, flying in at 40 m/s. */
  function laneScene(withInstruction: boolean) {
    const world = createWorld(1);
    const player = initFlightState(layout);
    const pose = placeShipInPortFrame(layout, laveDockGeometry(), {
      nosePastPlane: -30,
      forwardSpeed: 40,
    });
    const ship = spawnTrader(world, pose.position, {
      orientation: pose.orientation,
      speed: 40,
    });
    ship.nav.desiredSpeed = 40;
    // A bystander that holds the docking ship as its target.
    const holder = spawnTrader(world, along(6_000));
    holder.nav.targetId = ship.id;
    if (withInstruction && ship.ai !== null) {
      setDockInstruction(ship.ai, {
        stage: 9,
        matchRotation: 1,
        speed: 96,
        range: 24,
      });
    }
    return { world, player, ship, holder };
  }

  function registry(delivered: AiEvent[]): AiRegistry {
    return {
      priority: {
        think: () => undefined,
        onEvent: (_ctx, event) => {
          delivered.push(event);
        },
      },
    };
  }

  /** The tick on which the twin's pose, flown without an instruction, is first captured. */
  function firstCaptureTick(): number {
    const { world, player, ship } = laneScene(false);
    const box = wegoliteShipBox(
      npcHullBoxes().get(TRADER)?.boundingBox ?? {
        min: DOCK,
        max: DOCK,
      },
    );
    const geometry = {
      ...laveDockGeometry(),
      ship: box,
      corridor: apertureHalfExtents(laveDockGeometry().port, {
        width: box.max.x - box.min.x,
        height: box.max.y - box.min.y,
      }),
    };
    for (let tick = 1; tick <= 600; tick += 1) {
      player.tick = tick;
      stepWorld(world, player, layout, DT, registry([]), dockingFacts());
      const snapshot = dockSnapshot(layout, ship, geometry, 0);
      if (classifyCorridor(snapshot, geometry).capture) return tick;
    }
    throw new Error("the twin never reached the capture plane");
  }

  it("retires the ship on the tick classifyCorridor first reports capture, with no kill, debris or AI event", () => {
    const expectedTick = firstCaptureTick();
    expect(expectedTick).toBeGreaterThan(1);
    const { world, player, ship, holder } = laneScene(true);
    const delivered: AiEvent[] = [];
    const byTick: SimEvent[][] = [];

    for (let tick = 1; tick <= expectedTick; tick += 1) {
      player.tick = tick;
      byTick.push(
        stepWorld(
          world,
          player,
          layout,
          DT,
          registry(delivered),
          dockingFacts(),
        ),
      );
      if (tick < expectedTick) expect(world.store.get(ship.id)).toBeDefined();
    }

    expect(world.store.get(ship.id)).toBeUndefined();
    expect(world.store.get(holder.id)).toBeDefined();
    const last = byTick[byTick.length - 1] ?? [];
    expect(last).toEqual([{ kind: "entityRemoved", id: ship.id }]);
    expect(byTick.flat().filter((e) => e.kind === "shipDestroyed")).toEqual([]);
    expect(delivered).toEqual([]);
    expect(world.aiQueue).toEqual([]);
    const debris = world.store.live.filter(
      (e) => e.kind === "cargo" || e.kind === "wreckage",
    );
    expect(debris).toEqual([]);
  });

  // Oolite's pull-in belongs to the corridor test itself and reads the pose
  // alone (`DockEntity.m:711-713`, `:765-767`): a ship holding no docking
  // instructions is pulled in on the same tick as one holding them (review
  // finding F1, WR-01).
  it("pulls in a ship holding no instruction on its pose alone, on the same tick", () => {
    const expectedTick = firstCaptureTick();
    const { world, player, ship } = laneScene(false);
    for (let tick = 1; tick <= expectedTick; tick += 1) {
      player.tick = tick;
      stepWorld(world, player, layout, DT, registry([]), dockingFacts());
      if (tick < expectedTick) expect(world.store.get(ship.id)).toBeDefined();
    }
    expect(world.store.get(ship.id)).toBeUndefined();
    expect(world.station.launchBlockedUntil).toBe(expectedTick + 720);
  });

  it("pulls in an escort that follows its docking mother into the slot without instructions", () => {
    const { world, player, ship: mother } = laneScene(true);
    const behind = placeShipInPortFrame(layout, laveDockGeometry(), {
      nosePastPlane: -230,
      forwardSpeed: 40,
    });
    const escort = spawnTrader(world, behind.position, {
      orientation: behind.orientation,
      speed: 40,
    });
    escort.nav.desiredSpeed = 40;
    escort.ownerId = mother.id;
    expect(held(escort)).toBeNull();

    let motherGone = 0;
    let escortGone = 0;
    for (let tick = 1; tick <= 1_200 && escortGone === 0; tick += 1) {
      player.tick = tick;
      stepWorld(world, player, layout, DT, registry([]), dockingFacts());
      if (motherGone === 0 && world.store.get(mother.id) === undefined) {
        motherGone = tick;
      }
      if (world.store.get(escort.id) === undefined) escortGone = tick;
    }

    expect(motherGone).toBeGreaterThan(0);
    expect(escortGone).toBeGreaterThan(motherGone);
    expect(world.station.launchBlockedUntil).toBe(escortGone + 720);
  });

  it("captures nothing when the step has no port facts", () => {
    const { world, player, ship } = laneScene(true);
    for (let tick = 1; tick <= 600; tick += 1) {
      player.tick = tick;
      stepWorld(world, player, layout, DT, registry([]));
    }
    expect(world.store.get(ship.id)).toBeDefined();
  });
});

describe("the stand-in on malformed dock slots (T-23-35)", () => {
  it("should never throw on a malformed dock slot, whatever the request or the step", () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.oneof(fc.double(), fc.integer(), fc.string(), fc.constant(null)),
        ),
        fc.double({ min: -30_000, max: 30_000, noNaN: true }),
        (slot, out) => {
          // Arrange
          const world = createWorld(1);
          const ship = spawnTrader(world, along(out));
          Reflect.set(ship.ai?.params ?? {}, "dock", slot);
          const player = initFlightState(layout);
          player.tick = 1;

          // Act
          const act = (): void => {
            requestFrom(world, ship);
            stepWorld(world, player, layout, DT, {}, dockingFacts());
          };

          // Assert
          expect(act).not.toThrow();
        },
      ),
    );
  });
});
