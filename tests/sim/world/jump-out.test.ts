// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The witchspace exit of the WORLD-09 stand-in (plan 23-19, D-02): an NPC
 * jumps out where its AI decides, through `ShipControl.exitSystem`, and its
 * group and escorts follow through a virtual wormhole.
 *
 * Oolite: `performHyperSpaceExitReplace:toSystem:` (`ShipEntityAI.m:2392-2459`),
 * `checkShipsInVicinityForWitchJumpExit` (`ShipEntity.m:12498-12536`),
 * `ShipExitSystem` (`OOJSShip.m:3049-3075`).
 *
 * The chart is `ROW_CHART` (`tests/helpers/ai-facts.ts`): from system 0,
 * system 3 lies 3.6 LY away and system 1 6.8 LY away; every other system is
 * beyond 7 LY. The `adder` kind has a hyperspace motor, `test-ship` none.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { createPriorityAi, priorityAi } from "../../../src/sim/ai/priority.js";
import {
  foundTarget,
  writeConstructorState,
} from "../../../src/sim/ai/priority/state.js";
import type { AiContext, AiEvent } from "../../../src/sim/ai/types.js";
import type { SimEvent } from "../../../src/sim/events.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import { identity, vec } from "../../../src/sim/math.js";
import type { NpcStepFacts } from "../../../src/sim/npc/stats.js";
import { createRngState, rngNext } from "../../../src/sim/rng.js";
import type { Entity, SpawnInit } from "../../../src/sim/world/entity.js";
import type { EntityId } from "../../../src/sim/world/ids.js";
import {
  entityHashes,
  serializeWorldSection,
} from "../../../src/sim/world/serialize.js";
import { stepWorld } from "../../../src/sim/world/step.js";
import type { AiRegistry } from "../../../src/sim/world/step.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { rowSystemFacts } from "../../helpers/ai-facts.js";
import { laveFixture } from "../../helpers/lave.js";

const { layout } = laveFixture();

/** The trader's compiled mass in kg (any positive mass will do). */
const TRADER_MASS = 20_000;

/** A blocker's mass: `sqrt(0.1 x 1e9)` = 10 km of blockage. */
const HEAVY_MASS = 1e9;

/** Where the scene's ships fly: 50 km above the witchpoint, far from the station and both buoys. */
const HERE = vec(0, 50_000, 0);

describe("exitSystem: the jump (D-02)", () => {
  it("should retire an unblocked trader, spend 10 x the distance in fuel and answer true", () => {
    // Arrange
    const scene = jumpScene();
    const trader = ship(scene.world, { specKey: "adder", fuel: 70 });

    // Act
    const { results, events } = runTick(scene, {
      [trader.id]: (ctx) => ctx.ctl.exitSystem(ctx.self, 3),
    });

    // Assert
    expect(results.get(trader.id)).toEqual([true]);
    expect(scene.world.store.get(trader.id)).toBeUndefined();
    expect(trader.fuel).toBe(70 - 36);
    expect(events).toContainEqual({ kind: "entityRemoved", id: trader.id });
  });

  it("should leave without a kill, debris or credit", () => {
    // Arrange
    const scene = jumpScene();
    const trader = ship(scene.world, { specKey: "adder", fuel: 70 });
    const nextId = scene.world.store.nextId;

    // Act
    const { events } = runTick(scene, {
      [trader.id]: (ctx) => ctx.ctl.exitSystem(ctx.self, 1),
    });

    // Assert
    expect(events.map((event) => event.kind)).toEqual(["entityRemoved"]);
    expect(scene.world.store.nextId).toBe(nextId);
    expect(scene.world.store.live).toHaveLength(0);
  });

  it("should refuse a ship without a hyperspace motor", () => {
    // Arrange
    const scene = jumpScene();
    const ship0 = ship(scene.world, { specKey: "test-ship", fuel: 70 });

    // Act
    const { results } = runTick(scene, {
      [ship0.id]: (ctx) => ctx.ctl.exitSystem(ctx.self, 3),
    });

    // Assert
    expect(results.get(ship0.id)).toEqual([false]);
    expect(ship0.dead).toBe(false);
    expect(ship0.fuel).toBe(70);
  });

  it("should refuse, with no event, when no system lies within 0.1 x fuel", () => {
    // Arrange: 3.5 LY of fuel, the nearest system is 3.6 LY away
    const scene = jumpScene();
    const trader = ship(scene.world, { specKey: "adder", fuel: 35 });

    // Act
    const { results, delivered } = runTick(scene, {
      [trader.id]: (ctx) => ctx.ctl.exitSystem(ctx.self),
    });

    // Assert
    expect(results.get(trader.id)).toEqual([false]);
    expect(delivered).toEqual([]);
    expect(trader.dead).toBe(false);
  });

  it("should reach a system exactly 0.1 x fuel away, as Oolite's float range does", () => {
    // Arrange: 0.1f x 36 is a little over 3.6, and 0.4 x 9 a little over 3.6 too
    const scene = jumpScene();
    const trader = ship(scene.world, { specKey: "adder", fuel: 36 });

    // Act
    const { results } = runTick(scene, {
      [trader.id]: (ctx) => ctx.ctl.exitSystem(ctx.self, 3),
    });

    // Assert
    expect(results.get(trader.id)).toEqual([true]);
    expect(trader.fuel).toBe(0);
  });

  it("should refuse a destination outside the systems in range", () => {
    // Arrange: system 4 is 10 LY away, system 2 13.6 LY, system 0 is here
    const scene = jumpScene();
    const trader = ship(scene.world, { specKey: "adder", fuel: 70 });

    // Act
    const { results } = runTick(scene, {
      [trader.id]: (ctx) =>
        [4, 2, 0].map((d) => ctx.ctl.exitSystem(ctx.self, d)),
    });

    // Assert
    expect(results.get(trader.id)).toEqual([[false, false, false]]);
    expect(trader.dead).toBe(false);
    expect(trader.fuel).toBe(70);
  });

  it("should refuse a ship that has already left", () => {
    // Arrange
    const scene = jumpScene();
    const trader = ship(scene.world, { specKey: "adder", fuel: 70 });

    // Act
    const { results } = runTick(scene, {
      [trader.id]: (ctx) => [
        ctx.ctl.exitSystem(ctx.self, 3),
        ctx.ctl.exitSystem(ctx.self, 3),
      ],
    });

    // Assert
    expect(results.get(trader.id)).toEqual([[true, false]]);
    expect(trader.fuel).toBe(34);
  });

  it("should name the blocker nearer the player, deliver the event before the call returns and answer false", () => {
    // Arrange: both heavies block; the lower id lies nearer the trader but
    // farther from the player, so only the player's sorted order names the other
    const scene = jumpScene();
    const trader = ship(scene.world, { specKey: "adder", fuel: 70 });
    const nearTrader = ship(scene.world, {
      specKey: "heavy",
      position: vec(0, 50_000, 2_000),
    });
    const nearPlayer = ship(scene.world, {
      specKey: "heavy",
      position: vec(0, 50_000, -5_000),
    });
    scene.player.position = vec(0, 50_000, -40_000);

    // Act
    const { results, deliveredAt } = runTick(scene, {
      [trader.id]: (ctx) => ctx.ctl.exitSystem(ctx.self, 3),
    });

    // Assert
    expect(nearTrader.id).toBeLessThan(nearPlayer.id);
    expect(results.get(trader.id)).toEqual([false]);
    expect(deliveredAt.get(trader.id)).toEqual([
      `${trader.id}:shipWitchspaceBlocked(${nearPlayer.id})`,
    ]);
    expect(foundTarget(aiOf(trader))).toBe(nearPlayer.id);
    expect(trader.dead).toBe(false);
    expect(trader.fuel).toBe(70);
  });

  it("should be blocked by the main station within its blockage radius", () => {
    // Arrange: 2 km from the station, well inside sqrt(0.1 x its mass)
    const scene = jumpScene();
    const station = layout.station.position;
    const trader = ship(scene.world, {
      specKey: "adder",
      fuel: 70,
      position: vec(station.x, station.y + 2_000, station.z),
    });

    // Act
    const { results, deliveredAt } = runTick(scene, {
      [trader.id]: (ctx) => ctx.ctl.exitSystem(ctx.self, 3),
    });

    // Assert
    expect(results.get(trader.id)).toEqual([false]);
    expect(deliveredAt.get(trader.id)).toEqual([
      `${trader.id}:shipWitchspaceBlocked(3)`,
    ]);
  });

  it("should not count the docked player as a blocker", () => {
    // Arrange: the player sits on top of the trader, docked
    const scene = jumpScene();
    const trader = ship(scene.world, { specKey: "adder", fuel: 70 });
    scene.player.mode = "docked";
    scene.player.position = vec(HERE.x + 10, HERE.y, HERE.z);

    // Act
    const { results } = runTick(scene, {
      [trader.id]: (ctx) => ctx.ctl.exitSystem(ctx.self, 3),
    });

    // Assert
    expect(results.get(trader.id)).toEqual([true]);
  });

  it("should count the player in flight as a blocker", () => {
    // Arrange: 100 m away, inside sqrt(0.1 x the player's mass)
    const scene = jumpScene();
    const trader = ship(scene.world, { specKey: "adder", fuel: 70 });
    scene.player.position = vec(HERE.x + 100, HERE.y, HERE.z);

    // Act
    const { results, deliveredAt } = runTick(scene, {
      [trader.id]: (ctx) => ctx.ctl.exitSystem(ctx.self, 3),
    });

    // Assert
    expect(results.get(trader.id)).toEqual([false]);
    expect(deliveredAt.get(trader.id)).toEqual([
      `${trader.id}:shipWitchspaceBlocked(100)`,
    ]);
  });

  it.each([
    {
      draw: "below one half",
      accept: (u: number) => u < 0.5,
      system: 1,
      fuel: 2,
    },
    {
      draw: "at or above one half",
      accept: (u: number) => u >= 0.5,
      system: 3,
      fuel: 34,
    },
  ])(
    "should pick the listed system the combat stream's first draw gives without a destination ($draw)",
    ({ accept, fuel }) => {
      // Arrange: the list is [1, 3]; `floor(u x 2)` picks system 1 below one
      // half. The seed is set in the think, after the update's own draws.
      const scene = jumpScene();
      const trader = ship(scene.world, { specKey: "adder", fuel: 70 });
      const seed = seedWithFirstDraw(accept);
      const aiBefore = trader.rng.ai;
      const afterOneDraw = createRngState(seed);
      rngNext(afterOneDraw);

      // Act
      const { results } = runTick(scene, {
        [trader.id]: (ctx) => {
          trader.rng.combat = seed;
          return ctx.ctl.exitSystem(ctx.self);
        },
      });

      // Assert
      expect(results.get(trader.id)).toEqual([true]);
      expect(trader.fuel).toBe(fuel);
      expect(trader.rng.combat).toBe(afterOneDraw.s);
      expect(trader.rng.ai).toBe(aiBefore);
    },
  );

  it("should draw nothing without a destination when only one system is in range", () => {
    // Arrange: only system 3 is within 3.6 LY
    const scene = jumpScene();
    const trader = ship(scene.world, { specKey: "adder", fuel: 36 });
    let combatBefore = 0;

    // Act
    const { results } = runTick(scene, {
      [trader.id]: (ctx) => {
        combatBefore = trader.rng.combat;
        return ctx.ctl.exitSystem(ctx.self, -1);
      },
    });

    // Assert
    expect(results.get(trader.id)).toEqual([true]);
    expect(trader.rng.combat).toBe(combatBefore);
  });

  it("should change nothing when notifyGroupOfWormhole follows a successful exit", () => {
    // Arrange
    const scene = jumpScene();
    const trader = ship(scene.world, { specKey: "adder", fuel: 70 });
    const escort = ship(scene.world, {
      specKey: "adder",
      ownerId: trader.id,
      escortSlot: 0,
      position: vec(300, 50_000, 0),
    });
    let before = "";
    let after = "";

    // Act
    runTick(scene, {
      [trader.id]: (ctx) => {
        ctx.ctl.exitSystem(ctx.self, 3);
        before = snapshotOf(scene.world);
        ctx.ctl.notifyGroupOfWormhole(ctx.self);
        after = snapshotOf(scene.world);
      },
    });

    // Assert
    expect(escort.dead).toBe(false);
    expect(after).toBe(before);
  });
});

describe("exitSystemFor over arbitrary ships (totality)", () => {
  it("should never throw, and either retire the ship with less fuel or leave it as it was", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 255 }),
        fc.option(fc.integer({ min: -3, max: 300 }), { nil: undefined }),
        fc.boolean(),
        fc.tuple(
          fc.double({ min: -60_000, max: 60_000, noNaN: true }),
          fc.double({ min: -60_000, max: 60_000, noNaN: true }),
          fc.double({ min: -60_000, max: 60_000, noNaN: true }),
        ),
        (fuel, destination, withBlocker, [x, y, z]) => {
          // Arrange
          const scene = jumpScene();
          const trader = ship(scene.world, {
            specKey: "adder",
            fuel,
            position: vec(x, y, z),
          });
          if (withBlocker) {
            ship(scene.world, {
              specKey: "heavy",
              position: vec(x + 1_000, y, z),
            });
          }

          // Act
          const { results } = runTick(scene, {
            [trader.id]: (ctx) => ctx.ctl.exitSystem(ctx.self, destination),
          });

          // Assert
          const answer = results.get(trader.id)?.[0];
          if (answer === true) {
            expect(trader.dead).toBe(true);
            expect(trader.fuel).toBeLessThan(fuel);
          } else {
            expect(answer).toBe(false);
            expect(trader.dead).toBe(false);
            expect(trader.fuel).toBe(fuel);
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});

// Helpers

type ThinkScript = (ctx: AiContext) => unknown;

interface JumpScene {
  readonly world: World;
  readonly player: FlightState;
  readonly facts: NpcStepFacts;
}

/** A fresh world, the player in flight far from the scene, the row chart and the two masses. */
function jumpScene(): JumpScene {
  const world = createWorld(1);
  const player = initFlightState(layout);
  player.mode = "inFlight";
  player.position = vec(0, 120_000, 0);
  return {
    world,
    player,
    facts: {
      system: rowSystemFacts(),
      masses: [
        { specKey: "adder", mass: TRADER_MASS },
        { specKey: "heavy", mass: HEAVY_MASS },
      ],
    },
  };
}

/** A live ship with a started priority AI at `HERE`. */
function ship(world: World, overrides: Partial<SpawnInit> = {}): Entity {
  const ai = createPriorityAi("trader", 0);
  writeConstructorState(ai, 7200);
  const init: SpawnInit = {
    kind: "ship",
    specKey: "adder",
    scanClass: "CLASS_NEUTRAL",
    position: HERE,
    orientation: identity(),
    radius: 20,
    speed: 0,
    ai,
    ...overrides,
  };
  const result = spawnEntity(world, init, 0);
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

function aiOf(entity: Entity) {
  if (entity.ai === null) throw new Error("the ship has no AI");
  return entity.ai;
}

interface TickResult {
  /** Each scripted ship's script results, in think order. */
  readonly results: Map<EntityId, unknown[]>;
  /** Every delivery of the tick, as `<to>:<name>(<a>)`. */
  readonly delivered: string[];
  /** The deliveries each scripted ship saw before its script returned. */
  readonly deliveredAt: Map<EntityId, string[]>;
  readonly events: SimEvent[];
}

/**
 * One world step at tick 1 with a test module under the priority key that
 * drains after its think (D-16, D-21): a ship's think runs its script; every
 * delivery is logged, then handled by the real priority `onEvent`.
 */
function runTick(
  scene: JumpScene,
  scripts: Readonly<Record<number, ThinkScript>>,
): TickResult {
  const results = new Map<EntityId, unknown[]>();
  const delivered: string[] = [];
  const deliveredAt = new Map<EntityId, string[]>();
  scene.player.tick = 1;
  const registry: AiRegistry = {
    priority: {
      think: (ctx) => {
        const script = scripts[ctx.self];
        if (script === undefined) return;
        const from = delivered.length;
        const result = script(ctx);
        results.set(ctx.self, [...(results.get(ctx.self) ?? []), result]);
        deliveredAt.set(ctx.self, delivered.slice(from));
      },
      onEvent: (ctx, event) => {
        delivered.push(describeEvent(event));
        priorityAi.onEvent?.(ctx, event);
      },
      drainAfterThink: true,
    },
  };
  const events = stepWorld(
    scene.world,
    scene.player,
    layout,
    1 / 120,
    registry,
    scene.facts,
  );
  return { results, delivered, deliveredAt, events };
}

function describeEvent(event: AiEvent): string {
  const args = [event.a, event.b]
    .filter((v) => v !== undefined)
    .map(String)
    .join(",");
  return `${String(event.to)}:${event.name}(${args})`;
}

/** The first seed whose first mulberry32 draw satisfies `accept`. */
function seedWithFirstDraw(accept: (u: number) => boolean): number {
  for (let seed = 1; seed < 1_000_000; seed += 1) {
    if (accept(rngNext(createRngState(seed)))) return seed;
  }
  throw new Error("no seed found");
}

/** Every hashed entity line and the world section, as one string. */
function snapshotOf(world: World): string {
  return [
    ...entityHashes(world).map(([id, line]) => `${id}:${line}`),
    serializeWorldSection(world),
  ].join("\n");
}
