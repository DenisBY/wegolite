// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Landing on the planet (WORLD-09, plan 23-19, D-03): the native
 * LAND_ON_PLANET behaviour (`behaviour_land_on_planet:`,
 * `ShipEntity.m:4966-5000`), its entry (`performLandOnPlanet`,
 * `ShipEntityAI.m:419-432`), the near-surface event (`checkForAegis`,
 * `ShipEntity.m:6672-6690`) and the stand-in's removal through
 * `retireShip(id, "landed")` once `distance + collisionRadius < planet
 * radius` (`:4980`, `landOnPlanet:`, `:12219-12233`).
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { createPriorityAi } from "../../../src/sim/ai/priority.js";
import { writeConstructorState } from "../../../src/sim/ai/priority/state.js";
import type { AiContext, AiEvent } from "../../../src/sim/ai/types.js";
import type { SimEvent } from "../../../src/sim/events.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import {
  add,
  axisAngle,
  dot,
  identity,
  mul,
  rotate,
  scale,
  vec,
} from "../../../src/sim/math.js";
import type { Quat, Vec3 } from "../../../src/sim/math.js";
import type { NpcStepFacts } from "../../../src/sim/npc/stats.js";
import type { Entity, SpawnInit } from "../../../src/sim/world/entity.js";
import { PLANET_ID } from "../../../src/sim/world/ids.js";
import type { EntityId } from "../../../src/sim/world/ids.js";
import { stepWorld } from "../../../src/sim/world/step.js";
import type { AiRegistry } from "../../../src/sim/world/step.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { laveFixture } from "../../helpers/lave.js";
import { realNpcFlightTable } from "../../helpers/npc-flight.js";

const { layout } = laveFixture();
const planet = layout.planet;

/** The unit vector from the planet's centre up through the scene. */
const UP = vec(0, 1, 0);

/** The point `height` metres above the planet's surface, straight up. */
function above(height: number): Vec3 {
  return add(planet.position, scale(UP, planet.radius + height));
}

/** The ship's collision radius. */
const SHIP_RADIUS = 20;

/** Two minutes of steps: the bound of the landing scenario. */
const LANDING_BOUND_TICKS = 120 * 120;

describe("perform LAND_ON_PLANET (performLandOnPlanet)", () => {
  it("should land a ship near the surface, flying to the planet's centre", () => {
    // Arrange
    const scene = landScene();
    const lander = ship(scene.world, above(400));

    // Act
    runTicks(scene, 2, {
      [lander.id]: (ctx, tick) => {
        if (tick === 1) ctx.ctl.perform(ctx.self, "LAND_ON_PLANET");
      },
    });

    // Assert
    expect(lander.nav.behaviour).toBe("LAND_ON_PLANET");
    expect(lander.nav.destination).toEqual(planet.position);
  });

  it("should give IDLE to a ship that is not near the surface", () => {
    // Arrange: 5 km up
    const scene = landScene();
    const lander = ship(scene.world, above(5_000));

    // Act
    runTicks(scene, 2, {
      [lander.id]: (ctx, tick) => {
        if (tick === 1) ctx.ctl.perform(ctx.self, "LAND_ON_PLANET");
      },
    });

    // Assert
    expect(lander.nav.behaviour).toBe("IDLE");
  });
});

describe("behaviour_land_on_planet", () => {
  it("should want speed 0, turn its tail to the planet and back into it", () => {
    // Arrange: nose down at the planet, 400 m above the surface, at speed
    const scene = landScene();
    const lander = ship(scene.world, above(400), { speed: 40 });
    lander.orientation = noseDown();
    expect(dot(rotate(lander.orientation, vec(0, 0, -1)), UP)).toBeCloseTo(-1);

    // Act
    const backing: { at: { tail: number; inward: number } | null } = {
      at: null,
    };
    runTicks(scene, LANDING_BOUND_TICKS, {
      [lander.id]: (ctx, tick) => {
        if (tick === 1) ctx.ctl.perform(ctx.self, "LAND_ON_PLANET");
        const inward = dot(lander.velocity, scale(UP, -1));
        if (backing.at === null && inward > 0) {
          const forward = rotate(lander.orientation, vec(0, 0, -1));
          backing.at = { tail: dot(forward, UP), inward };
        }
      },
    });

    // Assert: it was facing away from the planet when it started to back in
    expect(lander.nav.desiredSpeed).toBe(0);
    expect(backing.at).not.toBeNull();
    const at = backing.at ?? { tail: 0, inward: 0 };
    expect(at.tail).toBeGreaterThan(0.99);
  });

  it("should turn a ship stopped with its nose at the planet and land it, not back it away (FIDELITY E-273)", () => {
    // Arrange: a Mamba at rest 96 m above the surface, its nose 0.06 rad off
    // the planet's centre across its right axis. An exactly nose-on ship
    // pitches straight out of the MAX_COS2 cone and lands even on Oolite's
    // rule; the soak's Mamba 203 was 3.6 degrees off with the offset across
    // its right axis, so it rolled first and its backward push reached 50 m/s.
    // The stock default stats (thrust 15) would hide it, hence the real
    // flight table.
    const scene = landScene({ flight: realNpcFlightTable() });
    const lander = ship(scene.world, above(96), {
      specKey: "mamba",
      orientation: noseDown(0.06),
    });
    const forward = rotate(lander.orientation, vec(0, 0, -1));
    expect(dot(forward, scale(UP, -1))).toBeGreaterThan(0.99);
    expect(lander.speed).toBe(0);
    expect(lander.velocity).toEqual(vec(0, 0, 0));

    // Act
    let outward = 0;
    const { events, tick } = runTicks(scene, LANDING_BOUND_TICKS, {
      [lander.id]: (ctx, t) => {
        if (t === 1) ctx.ctl.perform(ctx.self, "LAND_ON_PLANET");
        outward = Math.max(outward, dot(lander.velocity, UP));
      },
    });

    // Assert: it landed and never backed away from the planet
    expect(lander.dead).toBe(true);
    expect(tick).toBeLessThan(LANDING_BOUND_TICKS);
    expect(events).toContainEqual({ kind: "entityRemoved", id: lander.id });
    expect(outward).toBeLessThan(1);
  });
});

describe("the landing exit (D-03)", () => {
  it("should land a ship 400 m above the surface within two minutes, with no kill, debris or credit", () => {
    // Arrange
    const scene = landScene();
    const lander = ship(scene.world, above(400));
    const nextId = scene.world.store.nextId;

    // Act
    const { events, tick } = runTicks(scene, LANDING_BOUND_TICKS, {
      [lander.id]: (ctx, t) => {
        if (t === 1) ctx.ctl.perform(ctx.self, "LAND_ON_PLANET");
      },
    });

    // Assert
    expect(lander.dead).toBe(true);
    expect(tick).toBeLessThan(LANDING_BOUND_TICKS);
    expect(events.map((event) => event.kind)).toEqual(["entityRemoved"]);
    expect(scene.world.store.nextId).toBe(nextId);
  });

  it("should retire a landing ship on the first tick it is wholly inside the planet", () => {
    // Arrange: the centre 21 m under the surface, the radius 20 m
    const scene = landScene();
    const lander = ship(scene.world, above(-(SHIP_RADIUS + 1)));
    lander.nav.behaviour = "LAND_ON_PLANET";

    // Act
    const { events } = runTicks(scene, 1, {});

    // Assert
    expect(lander.dead).toBe(true);
    expect(events).toContainEqual({ kind: "entityRemoved", id: lander.id });
  });

  it("should not retire a landing ship that is only partly inside the planet", () => {
    // Arrange: the centre 19 m under the surface, the radius 20 m
    const scene = landScene();
    const lander = ship(scene.world, above(-(SHIP_RADIUS - 1)));
    lander.nav.behaviour = "LAND_ON_PLANET";
    lander.nav.destination = planet.position;
    lander.speed = 0;

    // Act
    runTicks(scene, 1, {});

    // Assert
    expect(lander.dead).toBe(false);
  });

  it("should not retire a ship inside the planet that is not landing", () => {
    // Arrange
    const scene = landScene();
    const ship0 = ship(scene.world, above(-100));
    ship0.nav.behaviour = "IDLE";

    // Act
    runTicks(scene, 1, {});

    // Assert
    expect(ship0.dead).toBe(false);
  });
});

describe("approachingPlanetSurface", () => {
  it("should be posted once, with the planet, when a ship enters the near-surface zone", () => {
    // Arrange: 600 m up is outside the zone, 400 m up inside; the ship moves
    // in its tick-2 think
    const scene = landScene();
    const lander = ship(scene.world, above(600));

    // Act
    const { delivered } = runTicks(scene, 3, {
      [lander.id]: (_ctx, tick) => {
        if (tick === 2) lander.position = above(400);
      },
    });

    // Assert
    expect(delivered).toEqual([
      `${lander.id}:approachingPlanetSurface(${PLANET_ID})`,
    ]);
  });

  it("should be posted again after the ship has left the zone and come back", () => {
    // Arrange
    const scene = landScene();
    const lander = ship(scene.world, above(5_000));
    const heights = [400, 5_000, 400];

    // Act
    const { delivered } = runTicks(scene, 3, {
      [lander.id]: (_ctx, tick) => {
        lander.position = above(heights[tick - 1] ?? 5_000);
      },
    });

    // Assert
    expect(delivered).toEqual([
      `${lander.id}:approachingPlanetSurface(${PLANET_ID})`,
      `${lander.id}:approachingPlanetSurface(${PLANET_ID})`,
    ]);
  });

  it("should be posted exactly once per entry over arbitrary moves", () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.oneof(
            fc.integer({ min: 0, max: 450 }),
            fc.integer({ min: 600, max: 3_000 }),
          ),
          { minLength: 1 },
        ),
        (heights) => {
          // Arrange: below 450 m is inside the zone, above 600 m outside
          const scene = landScene();
          const lander = ship(scene.world, above(5_000));
          let entries = 0;
          let inside = false;
          for (const height of heights) {
            if (height <= 450 && !inside) entries += 1;
            inside = height <= 450;
          }

          // Act
          const { delivered } = runTicks(scene, heights.length, {
            [lander.id]: (_ctx, tick) => {
              lander.position = above(heights[tick - 1] ?? 5_000);
            },
          });

          // Assert
          expect(delivered).toHaveLength(entries);
        },
      ),
      { numRuns: 100 },
    );
  });
});

// Helpers

type ThinkScript = (ctx: AiContext, tick: number) => void;

interface LandScene {
  readonly world: World;
  readonly player: FlightState;
  /** The NPC step facts `stepWorld` receives; none for the stock defaults. */
  readonly facts: NpcStepFacts | undefined;
}

function landScene(facts?: NpcStepFacts): LandScene {
  const world = createWorld(1);
  const player = initFlightState(layout);
  player.mode = "inFlight";
  player.position = vec(0, 0, 0);
  return { world, player, facts };
}

/** A live ship with a started priority AI at `position`, at rest, its nose along -Z. */
function ship(
  world: World,
  position: Vec3,
  overrides: Partial<SpawnInit> = {},
): Entity {
  const ai = createPriorityAi("trader", 0);
  writeConstructorState(ai, 7200);
  const init: SpawnInit = {
    kind: "ship",
    specKey: "adder",
    scanClass: "CLASS_NEUTRAL",
    position,
    orientation: identity(),
    radius: SHIP_RADIUS,
    speed: 0,
    ai,
    ...overrides,
  };
  const result = spawnEntity(world, init, 0);
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

/**
 * The orientation whose nose (local -Z) points straight down at the planet's
 * centre, then turned `lateralTilt` radians about world +Z, so the offset lies
 * along the ship's right axis and the steering must roll before it pitches.
 */
function noseDown(lateralTilt = 0): Quat {
  return mul(axisAngle(0, 0, 1, lateralTilt), axisAngle(1, 0, 0, -Math.PI / 2));
}

interface RunResult {
  /** Every delivery, as `<to>:<name>(<a>)`. */
  readonly delivered: string[];
  readonly events: SimEvent[];
  /** The last tick stepped. */
  readonly tick: number;
}

/**
 * Step the world from tick `from` for at most `count` ticks with a test module
 * under the priority key (draining after its think); stops early once every
 * scripted ship has left. A ship's think runs its script with the tick.
 */
function runTicks(
  scene: LandScene,
  count: number,
  scripts: Readonly<Record<number, ThinkScript>>,
  from = 1,
): RunResult {
  const delivered: string[] = [];
  const events: SimEvent[] = [];
  let tick = from;
  const registry: AiRegistry = {
    priority: {
      think: (ctx) => scripts[ctx.self]?.(ctx, tick),
      onEvent: (_ctx, event) => {
        delivered.push(describeEvent(event));
      },
      drainAfterThink: true,
    },
  };
  const scripted: EntityId[] = Object.keys(scripts).map(Number);
  for (let i = 0; i < count; i += 1) {
    tick = from + i;
    scene.player.tick = tick;
    events.push(
      ...stepWorld(
        scene.world,
        scene.player,
        layout,
        1 / 120,
        registry,
        scene.facts,
      ),
    );
    if (
      scripted.length > 0 &&
      scripted.every((id) => scene.world.store.get(id) === undefined)
    ) {
      break;
    }
  }
  return { delivered, events, tick };
}

function describeEvent(event: AiEvent): string {
  const args = [event.a, event.b]
    .filter((v) => v !== undefined)
    .map(String)
    .join(",");
  return `${String(event.to)}:${event.name}(${args})`;
}
