// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The collect half of `behaviour_intercept_target:` (AI-12, plan 24-14;
 * `ShipEntity.m:3827-3882`), over the real AI view. Expected values are derived
 * by hand from the cited lines, never from running the implementation.
 *
 * The collector is at the origin facing -Z. Every pod drifts: its `speed` is 0
 * and the speed the rules read is the magnitude of its velocity. With the stats
 * below the slow-down time is 96 / (4 x 5) = 4.8 s and the turn floor is
 * 200 x 0.005 x 1 x 2 = 2 m/s.
 */

import { describe, expect, it } from "vitest";

import { identity, vec } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import { behaviourCollectTarget } from "../../../src/sim/npc/behaviours/collect.js";
import type {
  SteerContext,
  SteerEvent,
} from "../../../src/sim/npc/dispatch.js";
import type { NpcFlightStats } from "../../../src/sim/npc/stats.js";
import { DT } from "../../../src/sim/time.js";
import type { Entity, SpawnInit } from "../../../src/sim/world/entity.js";
import { NO_ENTITY } from "../../../src/sim/world/ids.js";
import { createWorldView } from "../../../src/sim/world/view-impl.js";
import {
  createWorld,
  killEntity,
  spawnEntity,
} from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { laveFixture } from "../../helpers/lave.js";
import { playerInFlight } from "../../helpers/scoop-scenario.js";

describe("the speed of a ship that collects a pod", () => {
  // The pod drifts at 5 m/s, so at 100 m/s the ship closes at 95 m/s and 4.8 s
  // away is a range of 456 m: 471 m between the centres, less the radii 10 and 5.
  it.each([
    { name: "just inside the slow-down time", distance: 470.9, desired: 75 },
    { name: "just outside the slow-down time", distance: 471.1, desired: 200 },
  ])("should be $desired m/s $name", ({ distance, desired }) => {
    const scene = collectScene({
      speed: 100,
      podPosition: vec(0, 0, -distance),
      podVelocity: vec(3, 4, 0),
    });

    scene.steer();

    expect(scene.ship.nav.desiredSpeed).toBe(desired);
  });

  // A range of 2 m at a closing speed of about 1 m/s: the eta is about 2 s.
  it.each([
    { speed: 2, desired: 200 },
    { speed: 2.1, desired: 1.575 },
  ])(
    "should be $desired m/s close to the pod at $speed m/s, the turn floor being 2",
    ({ speed, desired }) => {
      const scene = collectScene({
        speed,
        podPosition: vec(0, 0, -17),
        podVelocity: vec(0, 1, 0),
      });

      scene.steer();

      expect(scene.ship.nav.desiredSpeed).toBeCloseTo(desired, 10);
    },
  );

  it.each([
    // 3837: 85 / 0 is +Infinity, so there is no slow-down.
    { name: "the pod's own speed", speed: 5, desired: 200 },
    // 85 / -1 is below 4.8: 4 x 0.75 = 3, under the pod's 5, so 3 + 5.
    { name: "less than the pod's speed", speed: 4, desired: 8 },
    // The same eta, but 2 m/s is not above the turn floor.
    { name: "the turn floor", speed: 2, desired: 200 },
  ])("should be $desired m/s when it flies at $name", ({ speed, desired }) => {
    const scene = collectScene({
      speed,
      podPosition: vec(0, 0, -100),
      podVelocity: vec(3, 4, 0),
    });

    scene.steer();

    expect(scene.ship.nav.desiredSpeed).toBe(desired);
  });

  it("should stay at 0.75 of its speed when that is just the pod's", () => {
    // Range 4 m, closing at 2 m/s: 8 x 0.75 = 6, not below the pod's 6.
    const scene = collectScene({
      speed: 8,
      podPosition: vec(0, 0, -19),
      podVelocity: vec(0, 6, 0),
    });

    scene.steer();

    expect(scene.ship.nav.desiredSpeed).toBe(6);
  });

  it.each([190, 200])(
    "should be its maximum, never more, for a pod at %d m/s",
    (podSpeed) => {
      // 150 x 0.75 = 112.5, plus the pod's speed, is above 200.
      const scene = collectScene({
        speed: 150,
        podPosition: vec(0, 0, -100),
        podVelocity: vec(0, podSpeed, 0),
      });

      scene.steer();

      expect(scene.ship.nav.desiredSpeed).toBe(200);
      expect(scene.ship.nav.targetId).toBe(scene.pod.id);
    },
  );
});

describe("the course of a ship that collects a pod", () => {
  it("should lead to the pod's position, to half its radius", () => {
    const scene = collectScene({ podPosition: vec(30, -40, -500) });

    scene.steer();

    expect(scene.ship.nav.destination).toEqual(vec(30, -40, -500));
    expect(scene.ship.nav.desiredRange).toBe(2.5);
  });

  it("should turn the ship towards the pod", () => {
    // Straight above and ahead: a negative pitch stick is nose up.
    const scene = collectScene({ podPosition: vec(0, 300, -300) });

    scene.steer();

    expect(scene.ship.steer.stickPitch).toBeLessThan(0);
  });

  it("should avoid another ship it is too close to", () => {
    const scene = collectScene({});
    const other = scene.spawn({
      kind: "ship",
      scanClass: "CLASS_NEUTRAL",
      position: vec(50, 0, 0),
      radius: 20,
    });
    scene.ship.steer.proximityAlert = other.id;

    scene.steer();

    expect(scene.ship.nav.behaviour).toBe("AVOID_COLLISION");
    expect(scene.ship.nav.destination).toEqual(vec(25, 0, 0));
  });

  it("should not avoid the pod itself", () => {
    const scene = collectScene({});
    scene.ship.steer.proximityAlert = scene.pod.id;

    scene.steer();

    expect(scene.ship.nav.behaviour).toBe("COLLECT_TARGET");
    expect(scene.ship.nav.destination).toEqual(scene.pod.position);
  });
});

describe("a ship that cannot collect its target", () => {
  it("should go idle and change nothing else when the pod is gone", () => {
    const scene = collectScene({});
    scene.ship.steer.frustration = 3;
    const before = structuredClone(scene.ship);
    killEntity(scene.world, scene.pod.id);

    scene.steer();

    expect(scene.ship).toEqual(idleFrom(before));
    expect(scene.events).toEqual([{ name: "shipTargetLost", b: scene.pod.id }]);
  });

  it("should go idle and change nothing else when the target is not cargo", () => {
    const scene = collectScene({});
    scene.pod.scanClass = "CLASS_ROCK";
    const before = structuredClone(scene.ship);

    scene.steer();

    expect(scene.ship).toEqual(idleFrom(before));
    expect(scene.events).toEqual([
      { name: "shipTargetLost", a: scene.pod.id, b: scene.pod.id },
    ]);
  });

  it("should go idle and change nothing else when the pod is empty", () => {
    // `CARGO_NOT_CARGO` (3832).
    const scene = collectScene({});
    scene.pod.podCommodity = "";
    scene.pod.podAmount = 0;
    const before = structuredClone(scene.ship);

    scene.steer();

    expect(scene.ship).toEqual(idleFrom(before));
    expect(scene.events).toEqual([
      { name: "shipTargetLost", a: scene.pod.id, b: scene.pod.id },
    ]);
  });

  it("should go idle, its course unchanged, when the pod is faster than it can fly", () => {
    const scene = collectScene({ podVelocity: vec(0, 201, 0) });
    const { destination } = structuredClone(scene.ship.nav);

    scene.steer();

    expect(scene.ship.nav).toMatchObject({
      behaviour: "IDLE",
      targetId: NO_ENTITY,
      destination,
    });
    expect(scene.events).toEqual([
      { name: "shipTargetLost", a: scene.pod.id, b: scene.pod.id },
    ]);
  });
});

describe("the frustration of a ship that collects a pod", () => {
  it("should measure the distance to where the pod was a tick ago", () => {
    // 120 m/s is 1 m a tick. The first course leads 300 m ahead.
    const scene = collectScene({
      podPosition: vec(0, 0, -100),
      podVelocity: vec(0, 0, -120),
    });
    scene.ship.nav.destination = vec(0, 0, -300);
    const distances: number[] = [];

    for (const podZ of [-100, -101, -102]) {
      scene.pod.position = vec(0, 0, podZ);
      scene.steer();
      distances.push(scene.ship.steer.successFactor);
    }

    expect(distances).toEqual([300, 100, 101]);
    expect(scene.ship.nav.destination).toEqual(vec(0, 0, -102));
  });

  it.each([
    { name: "fall by the tick on a gain", last: 101, from: 1, to: 1 - 1 / 120 },
    { name: "not fall below 0", last: 101, from: 0.005, to: 0 },
    {
      name: "rise by 0.9 ticks at the same distance",
      last: 100,
      from: 1,
      to: 1.0075,
    },
    { name: "rise by 0.9 ticks on a loss", last: 99, from: 1, to: 1.0075 },
  ])("should $name", ({ last, from, to }) => {
    const scene = collectScene({ podPosition: vec(0, 0, -100) });
    scene.ship.nav.destination = vec(0, 0, -100);
    scene.ship.steer.successFactor = last;
    scene.ship.steer.frustration = from;

    scene.steer();

    expect(scene.ship.steer.frustration).toBeCloseTo(to, 6);
    expect(scene.events).toEqual([]);
  });

  it("should be reported once, 1334 ticks into a chase that loses ground", () => {
    // The pod makes 1 m a tick and the ship 0.5 m, so no tick is a gain. Each
    // adds 0.9 / 120 = 0.0075 s: 1333 ticks make 9.9975 s, 1334 make 10.005 s.
    const scene = collectScene({
      speed: 60,
      podPosition: vec(0, 0, -100),
      podVelocity: vec(0, 0, -120),
    });
    scene.ship.nav.destination = vec(0, 0, -99);
    const reportedOn: number[] = [];

    for (let tick = 1; tick <= 1500; tick += 1) {
      scene.ship.position = vec(0, 0, -0.5 * tick);
      scene.pod.position = vec(0, 0, -100 - tick);
      const before = scene.events.length;
      scene.steer();
      if (scene.events.length > before) reportedOn.push(tick);
      if (tick === 1334) {
        expect(scene.ship.steer.frustration).toBeCloseTo(5.005, 2);
      }
    }

    expect(reportedOn).toEqual([1334]);
    expect(scene.events).toEqual([{ name: "shipAIFrustrated" }]);
  });
});

// Helpers

const { layout } = laveFixture();

const STATS: NpcFlightStats = {
  specKey: "collector",
  maxFlightSpeed: 200,
  maxFlightRoll: 2,
  maxFlightPitch: 1,
  thrust: 4,
  mass: 0,
  forwardWeapon: "EQ_WEAPON_NONE",
};

interface CollectScene {
  readonly world: World;
  readonly ship: Entity;
  readonly pod: Entity;
  readonly events: readonly SteerEvent[];
  readonly spawn: (init: SpawnPart) => Entity;
  /** One update of the behaviour; the ship and the pod stay where they are. */
  readonly steer: () => void;
}

type SpawnPart = Pick<SpawnInit, "kind" | "scanClass" | "position" | "radius"> &
  Partial<SpawnInit>;

/** A ship of radius 10 whose target is a drifting pod of radius 5. */
function collectScene({
  speed = 100,
  podPosition = vec(0, 0, -1000),
  podVelocity = vec(3, 4, 0),
}: {
  readonly speed?: number;
  readonly podPosition?: Vec3;
  readonly podVelocity?: Vec3;
}): CollectScene {
  const world = createWorld(24);
  const spawn = (init: SpawnPart): Entity => {
    const result = spawnEntity(
      world,
      { specKey: "collector", orientation: identity(), ...init },
      0,
    );
    if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
    return result.entity;
  };
  const ship = spawn({
    kind: "ship",
    scanClass: "CLASS_NEUTRAL",
    position: vec(0, 0, 0),
    radius: 10,
    speed,
  });
  const pod = spawn({
    kind: "cargo",
    scanClass: "CLASS_CARGO",
    position: podPosition,
    radius: 5,
    speed: 0,
    velocity: podVelocity,
    podCommodity: "food",
    podAmount: 1,
  });
  ship.nav.behaviour = "COLLECT_TARGET";
  ship.nav.targetId = pod.id;
  const events: SteerEvent[] = [];
  const ctx: SteerContext = {
    view: createWorldView(world, playerInFlight(), layout),
    stats: STATS,
    dt: DT,
    draw: () => {
      throw new Error("an unexpected draw");
    },
    emit: (event) => {
      events.push(event);
    },
  };
  return {
    world,
    ship,
    pod,
    events,
    spawn,
    steer: () => {
      behaviourCollectTarget(ship, ctx);
    },
  };
}

/** `before` as `noteLostTargetAndGoIdle` leaves it (`ShipEntity.m:8799-8804`). */
function idleFrom(before: Entity): Entity {
  return {
    ...before,
    nav: { ...before.nav, behaviour: "IDLE", targetId: NO_ENTITY },
    steer: { ...before.steer, frustration: 0 },
  };
}
