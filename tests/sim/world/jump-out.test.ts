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
import { RESPONSES } from "../../../src/sim/ai/priority/responses.js";
import {
  addDefenseTarget,
  defenseTargets,
  foundTarget,
  heldWormhole,
  primaryAggressor,
  readSlot,
  setPrimaryAggressor,
  wormholeTargetUntil,
  writeConstructorState,
} from "../../../src/sim/ai/priority/state.js";
import { NO_ENTITY } from "../../../src/sim/world/ids.js";
import { createWorldView } from "../../../src/sim/world/view-impl.js";
import type { WorldView } from "../../../src/sim/world/view.js";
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
import { FIXTURE_POD, debrisFixture } from "../../helpers/debris-fixture.js";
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

    // Assert: the jump-out event (D-12, plan 23.1-18) and the removal only
    expect(events.map((event) => event.kind)).toEqual([
      "shipJumpedOut",
      "entityRemoved",
    ]);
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

  it("should be blocked by a pod within its blockage radius, and not without the debris content (D-06)", () => {
    // Arrange: a pod 5 m from the trader; 5^2 = 25 < 0.1 x 993.37 = 99.337
    // (the class-free loop, ShipEntity.m:12517-12531)
    const withPod = (scene: JumpScene): { trader: Entity; pod: Entity } => {
      const trader = ship(scene.world, { specKey: "adder", fuel: 70 });
      const pod = spawnEntity(
        scene.world,
        {
          kind: "cargo",
          specKey: "barrel",
          scanClass: "CLASS_CARGO",
          position: vec(HERE.x, HERE.y, HERE.z + 5),
          orientation: identity(),
          radius: FIXTURE_POD.radius,
        },
        0,
      );
      if (!pod.ok) throw new Error(`spawn refused: ${pod.reason}`);
      return { trader, pod: pod.entity };
    };
    const base = jumpScene();
    const scene: JumpScene = {
      ...base,
      facts: { ...base.facts, debris: debrisFixture() },
    };
    const { trader, pod } = withPod(scene);
    const bare = jumpScene();
    const unweighed = withPod(bare);

    // Act
    const blocked = runTick(scene, {
      [trader.id]: (ctx) => ctx.ctl.exitSystem(ctx.self, 3),
    });
    const free = runTick(bare, {
      [unweighed.trader.id]: (ctx) => ctx.ctl.exitSystem(ctx.self, 3),
    });

    // Assert
    expect(blocked.results.get(trader.id)).toEqual([false]);
    expect(blocked.deliveredAt.get(trader.id)).toEqual([
      `${trader.id}:shipWitchspaceBlocked(${pod.id})`,
    ]);
    expect(free.results.get(unweighed.trader.id)).toEqual([true]);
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

describe("the followers' virtual wormhole (D-02)", () => {
  it("should suggest the wormhole to each escort and hold it at the leader's position with Oolite's expiry", () => {
    // Arrange
    const scene = followScene();
    const { leader, escorts } = scene;

    // Act
    const { delivered } = runTick(scene, {
      [leader.id]: (ctx) => ctx.ctl.exitSystem(ctx.self, 3),
    });

    // Assert: 220,000 kg sucked in (the base mass and the leader's) shrink at 4000 kg/s
    for (const escort of escorts) {
      expect(delivered).toContain(
        `${escort.id}:wormholeSuggested(${leader.id})`,
      );
    }
    const hole = viewOf(scene).wormhole(leader.id);
    expect(hole?.position).toEqual(HERE);
    expect(hole?.destination).toBe(3);
    expect(hole?.expiryTime).toBeCloseTo(1 / 120 + 220_000 / 4000, 9);
  });

  it("should store the wormhole in each follower's ws slot through its wormholeSuggested response", () => {
    // Arrange
    const scene = followScene();
    const { leader, escorts } = scene;
    const respond: EventScript = (ctx, event) => {
      if (event.name === "wormholeSuggested") {
        RESPONSES.standard_wormholeSuggested(ctx, [event.a ?? null]);
      }
    };

    // Act
    runTick(
      scene,
      { [leader.id]: (ctx) => ctx.ctl.exitSystem(ctx.self, 3) },
      { handlers: Object.fromEntries(escorts.map((e) => [e.id, respond])) },
    );

    // Assert: the escort holds the reference and flies into the hole
    for (const escort of escorts) {
      expect(readSlot(aiOf(escort).params, "ws")?.[2]).toBe(leader.id);
      expect(escort.nav.destination).toEqual(HERE);
      expect(escort.nav.desiredRange).toBe(0);
    }
  });

  it("should clear the follower's target silently and hold the marker at the wormhole's expiry when the suggestion arrives (R3-M4)", () => {
    // Arrange: the escort holds a ship target, a defense target and an aggressor
    const scene = followScene();
    const { leader, escorts } = scene;
    const escort = escorts[0] ?? fail();
    const enemy = ship(scene.world, {
      specKey: "test-ship",
      position: vec(4_000, 50_000, 4_000),
    });
    escort.nav.targetId = enemy.id;
    addDefenseTarget(aiOf(escort), enemy.id, () => true);
    setPrimaryAggressor(aiOf(escort), enemy.id);
    const seen: {
      at: { target: number; marker: number; earlier: string[] } | null;
    } = { at: null };
    const deliveredBefore: string[] = [];

    // Act
    const { delivered } = runTick(
      scene,
      { [leader.id]: (ctx) => ctx.ctl.exitSystem(ctx.self, 3) },
      {
        handlers: {
          [escort.id]: (ctx, event) => {
            deliveredBefore.push(event.name);
            if (event.name === "wormholeSuggested" && seen.at === null) {
              seen.at = {
                target: escort.nav.targetId,
                marker: wormholeTargetUntil(ctx.ai),
                earlier: deliveredBefore.slice(0, -1),
              };
            }
          },
        },
      },
    );

    // Assert
    const hole = viewOf(scene).wormhole(leader.id) ?? fail();
    expect(seen.at).not.toBeNull();
    const at = seen.at ?? fail();
    expect(at.target).toBe(NO_ENTITY);
    expect(at.earlier).toEqual([]);
    expect(at.marker / 120).toBeGreaterThan(hole.expiryTime);
    expect((at.marker - 1) / 120).toBeLessThanOrEqual(hole.expiryTime);
    expect(defenseTargets(aiOf(escort), () => true)).toEqual([enemy.id]);
    expect(primaryAggressor(aiOf(escort))).toBe(enemy.id);
    expect(
      delivered.filter((d) => d.startsWith(`${escort.id}:shipTargetLost`)),
    ).toEqual([]);
  });

  it("should deliver the target-less shipTargetLost inline when the follower's handler clears its target, then drop the marker (:5654)", () => {
    // Arrange
    const scene = followScene();
    const { leader, escorts } = scene;
    const escort = escorts[0] ?? fail();
    const order: string[] = [];

    // Act
    runTick(
      scene,
      { [leader.id]: (ctx) => ctx.ctl.exitSystem(ctx.self, 3) },
      {
        handlers: {
          [escort.id]: (ctx, event) => {
            order.push(describeEvent(event));
            if (event.name === "wormholeSuggested") {
              ctx.ctl.setTarget(ctx.self, NO_ENTITY);
              order.push("cleared");
            }
          },
        },
      },
    );

    // Assert
    expect(order.slice(0, 3)).toEqual([
      `${escort.id}:wormholeSuggested(${leader.id})`,
      `${escort.id}:shipTargetLost()`,
      "cleared",
    ]);
    expect(wormholeTargetUntil(aiOf(escort))).toBe(0);
  });

  it("should keep the marker of a follower that does not clear until the wormhole collapses, after which a clear posts nothing", () => {
    // Arrange
    const scene = followScene();
    const { leader, escorts } = scene;
    const escort = escorts[0] ?? fail();
    const quiet: EventScript = () => undefined;
    runTick(
      scene,
      { [leader.id]: (ctx) => ctx.ctl.exitSystem(ctx.self, 3) },
      { handlers: { [escort.id]: quiet } },
    );
    const marker = wormholeTargetUntil(aiOf(escort));

    // Act
    const { delivered } = runTick(
      scene,
      { [escort.id]: (ctx) => ctx.ctl.setTarget(ctx.self, NO_ENTITY) },
      { tick: marker, handlers: { [escort.id]: quiet } },
    );

    // Assert
    expect(marker).toBeGreaterThan(1);
    expect(delivered).toEqual([]);
  });

  it("should retire two escorts that reach the wormhole in time as jumped and keep a third that arrives after it collapsed", () => {
    // Arrange: two escorts inside the wormhole's radius, a third 5 km out
    const scene = followScene({ near: 2 });
    const { leader, escorts } = scene;
    const [first, second, late] = escorts;
    if (first === undefined || second === undefined || late === undefined) {
      fail();
    }
    runTick(scene, {
      [leader.id]: (ctx) => ctx.ctl.exitSystem(ctx.self, 3),
    });
    const expiry = viewOf(scene).wormhole(leader.id)?.expiryTime ?? fail();
    const collapsed = Math.floor(expiry * 120) + 1;

    // Act: the third reaches the wormhole's position after it collapsed
    late.position = HERE;
    const { events } = runTick(scene, {}, { tick: collapsed });

    // Assert
    expect(first.dead).toBe(true);
    expect(second.dead).toBe(true);
    expect(late.dead).toBe(false);
    expect(events.map((e) => e.kind)).not.toContain("entityRemoved");
    expect(viewOf(scene).wormhole(leader.id)).toBeUndefined();
  });

  it("should retire a late escort that reaches the wormhole on the last tick before it collapses", () => {
    // Arrange
    const scene = followScene();
    const { leader, escorts } = scene;
    const escort = escorts[0] ?? fail();
    runTick(scene, {
      [leader.id]: (ctx) => ctx.ctl.exitSystem(ctx.self, 3),
    });
    const expiry = viewOf(scene).wormhole(leader.id)?.expiryTime ?? fail();
    const lastOpen = Math.floor(expiry * 120);

    // Act
    escort.position = HERE;
    const { events } = runTick(scene, {}, { tick: lastOpen });

    // Assert
    expect(escort.dead).toBe(true);
    expect(events).toContainEqual({ kind: "entityRemoved", id: escort.id });
  });

  it("should extend the wormhole for the other followers by each mass it sucks in", () => {
    // Arrange: one escort inside the radius, one 5 km out
    const scene = followScene({ near: 1 });
    const { leader, escorts } = scene;
    const far = escorts[1] ?? fail();

    // Act
    runTick(scene, {
      [leader.id]: (ctx) => ctx.ctl.exitSystem(ctx.self, 3),
    });

    // Assert: the base mass, the leader's and the first escort's
    expect(heldWormhole(aiOf(far))?.expiry).toBeCloseTo(
      1 / 120 + (220_000 + TRADER_MASS) / 4000,
      9,
    );
  });

  it("should enter the wormhole at once through enterWormhole when it can fly there before the wormhole collapses", () => {
    // Arrange: 5 km out at 160 m/s, a little over 30 s
    const scene = followScene();
    const { leader, escorts } = scene;
    const escort = escorts[0] ?? fail();
    runTick(scene, {
      [leader.id]: (ctx) => ctx.ctl.exitSystem(ctx.self, 3),
    });

    // Act
    runTick(
      scene,
      { [escort.id]: (ctx) => ctx.ctl.enterWormhole(ctx.self) },
      {
        tick: 2,
      },
    );

    // Assert
    expect(escort.dead).toBe(true);
  });

  it("should refuse enterWormhole when the follower cannot fly there before the wormhole collapses", () => {
    // Arrange: 30 s of flight with 10 s left
    const scene = followScene();
    const { leader, escorts } = scene;
    const escort = escorts[0] ?? fail();
    runTick(scene, {
      [leader.id]: (ctx) => ctx.ctl.exitSystem(ctx.self, 3),
    });
    const expiry = viewOf(scene).wormhole(leader.id)?.expiryTime ?? fail();

    // Act
    runTick(
      scene,
      { [escort.id]: (ctx) => ctx.ctl.enterWormhole(ctx.self) },
      {
        tick: Math.floor((expiry - 10) * 120),
      },
    );

    // Assert
    expect(escort.dead).toBe(false);
  });

  it("should give a follower that resumes from a collision avoidance its saved ship target and no marker (R5-M2)", () => {
    // Arrange: a group member (no escort, so no formation refresh) avoids a
    // collision with a saved ship target when its leader jumps
    const scene = followScene();
    const { leader } = scene;
    const escort = groupMember(scene);
    const enemy = ship(scene.world, {
      specKey: "test-ship",
      position: vec(4_000, 50_000, 4_000),
    });
    avoiding(escort, enemy.id);
    runTick(
      scene,
      { [leader.id]: (ctx) => ctx.ctl.exitSystem(ctx.self, 3) },
      { handlers: { [escort.id]: () => undefined } },
    );
    expect(wormholeTargetUntil(aiOf(escort))).toBeGreaterThan(1);
    expect(escort.steer.saved).not.toBeNull();

    // Act: the avoidance ends at the next update
    escort.nav.desiredRange = 0;
    runTick(scene, {}, { tick: 2, handlers: { [escort.id]: () => undefined } });

    // Assert
    expect(escort.nav.targetId).toBe(enemy.id);
    expect(wormholeTargetUntil(aiOf(escort))).toBe(0);
  });

  it("should keep the marker of a follower whose resumed condition holds no target (R5-M2)", () => {
    // Arrange
    const scene = followScene();
    const { leader } = scene;
    const escort = groupMember(scene);
    avoiding(escort, NO_ENTITY);
    runTick(
      scene,
      { [leader.id]: (ctx) => ctx.ctl.exitSystem(ctx.self, 3) },
      { handlers: { [escort.id]: () => undefined } },
    );
    const marker = wormholeTargetUntil(aiOf(escort));

    // Act
    escort.nav.desiredRange = 0;
    runTick(scene, {}, { tick: 2, handlers: { [escort.id]: () => undefined } });

    // Assert
    expect(escort.nav.targetId).toBe(NO_ENTITY);
    expect(escort.steer.saved).toBeNull();
    expect(wormholeTargetUntil(aiOf(escort))).toBe(marker);
  });
});

/** One step of a sequence: what one ship does at the next tick. */
type Step =
  | { readonly kind: "jump"; readonly leader: number }
  | { readonly kind: "target"; readonly follower: number }
  | { readonly kind: "clear"; readonly follower: number }
  | {
      readonly kind: "resume";
      readonly follower: number;
      readonly saved: boolean;
    }
  | { readonly kind: "move"; readonly follower: number }
  | { readonly kind: "enter"; readonly follower: number }
  | { readonly kind: "wait"; readonly ticks: number };

describe("followers over arbitrary sequences (properties)", () => {
  const stepArb: fc.Arbitrary<Step> = fc.oneof(
    fc.record({ kind: fc.constant("jump" as const), leader: fc.nat(1) }),
    fc.record({ kind: fc.constant("target" as const), follower: fc.nat(3) }),
    fc.record({ kind: fc.constant("clear" as const), follower: fc.nat(3) }),
    fc.record({
      kind: fc.constant("resume" as const),
      follower: fc.nat(3),
      saved: fc.boolean(),
    }),
    fc.record({ kind: fc.constant("move" as const), follower: fc.nat(3) }),
    fc.record({ kind: fc.constant("enter" as const), follower: fc.nat(3) }),
    fc.record({
      kind: fc.constant("wait" as const),
      ticks: fc.integer({ min: 1, max: 8000 }),
    }),
  );

  it("should never let a priority ship hold a ship target and an unexpired wormhole marker at once (round-4 LOW)", () => {
    fc.assert(
      fc.property(fc.array(stepArb, { minLength: 1 }), (steps) => {
        const scene = twoLeaderScene();
        let tick = 1;
        for (const step of steps) {
          const scripts = scriptFor(scene, step);
          if (step.kind === "wait") tick += step.ticks;
          runTick(scene, scripts, {
            tick,
            handlers: clearingHandlers(scene, tick),
          });
          tick += 1;
          for (const ship0 of scene.world.store.live) {
            if (ship0.dead || ship0.ai === null) continue;
            const marked = wormholeTargetUntil(ship0.ai) > tick - 1;
            expect(marked && ship0.nav.targetId !== NO_ENTITY).toBe(false);
          }
        }
      }),
      { numRuns: 100 },
    );
  });

  it("should never retire a follower without a held, unexpired wormhole", () => {
    fc.assert(
      fc.property(fc.array(stepArb, { minLength: 1 }), (steps) => {
        const scene = twoLeaderScene();
        let tick = 1;
        for (const step of steps) {
          const scripts = scriptFor(scene, step);
          if (step.kind === "wait") tick += step.ticks;
          runTick(scene, scripts, { tick });
          for (const follower of scene.followers) {
            if (!follower.dead || follower.ai === null) continue;
            const hole = heldWormhole(follower.ai);
            expect(hole).not.toBeNull();
            expect(tick / 120).toBeLessThanOrEqual(hole?.expiry ?? -1);
          }
          scene.followers = scene.followers.filter((f) => !f.dead);
          tick += 1;
        }
      }),
      { numRuns: 100 },
    );
  });
});

// Helpers

/** Fail a test whose fixture is missing a ship. */
function fail(): never {
  throw new Error("the scene is missing a ship");
}

interface FollowScene extends JumpScene {
  readonly leader: Entity;
  readonly escorts: readonly Entity[];
}

/**
 * A motored trader at `HERE` with three escorts in its group (the group it
 * founded, as `setUpEscorts` makes it): `near` of them 60 m away, inside the
 * wormhole's radius, the others 5 km out.
 */
function followScene(options: { readonly near?: number } = {}): FollowScene {
  const scene = jumpScene();
  const leader = ship(scene.world, { specKey: "adder", fuel: 70 });
  const near = options.near ?? 0;
  const escorts = [0, 1, 2].map((slot) =>
    ship(scene.world, {
      specKey: "adder",
      ownerId: leader.id,
      escortSlot: slot,
      groupId: leader.id,
      position:
        slot < near
          ? vec(HERE.x + (slot === 0 ? 60 : -60), HERE.y, HERE.z)
          : vec(HERE.x + 5_000 * (slot + 1), HERE.y, HERE.z),
    }),
  );
  leader.groupId = leader.id;
  scene.world.groups = [{ id: leader.id, leader: leader.id }];
  return { ...scene, leader, escorts };
}

function viewOf(scene: JumpScene): WorldView {
  return createWorldView(
    scene.world,
    scene.player,
    layout,
    0,
    undefined,
    scene.facts,
  );
}

/** A member of the leader's group that is no escort, 5 km out. */
function groupMember(scene: FollowScene): Entity {
  return ship(scene.world, {
    specKey: "adder",
    groupId: scene.leader.id,
    position: vec(HERE.x, HERE.y, HERE.z + 5_000),
  });
}

/** Make `ship0` avoid a collision with its saved condition holding `target`. */
function avoiding(ship0: Entity, target: EntityId): void {
  ship0.steer.saved = {
    behaviour: "IDLE",
    targetId: target,
    desiredRange: 0,
    desiredSpeed: 0,
    destination: vec(ship0.position.x, ship0.position.y, ship0.position.z),
  };
  ship0.nav.behaviour = "AVOID_COLLISION";
  ship0.nav.destination = vec(
    ship0.position.x,
    ship0.position.y + 10,
    ship0.position.z,
  );
  ship0.nav.desiredRange = 1_000;
  ship0.nav.targetId = NO_ENTITY;
}

interface TwoLeaderScene extends JumpScene {
  readonly leaders: readonly Entity[];
  followers: Entity[];
  readonly enemy: Entity;
}

/** Two motored leaders 30 km apart, each with two escorts 200 m away, and an enemy ship. */
function twoLeaderScene(): TwoLeaderScene {
  const scene = jumpScene();
  const leaders = [0, 1].map((i) =>
    ship(scene.world, {
      specKey: "adder",
      fuel: 70,
      position: vec(i * 30_000, 50_000, 0),
    }),
  );
  const followers = leaders.flatMap((leader) =>
    [0, 1].map((slot) =>
      ship(scene.world, {
        specKey: "adder",
        ownerId: leader.id,
        escortSlot: slot,
        groupId: leader.id,
        position: vec(
          leader.position.x + (slot === 0 ? 200 : -200),
          leader.position.y,
          leader.position.z,
        ),
      }),
    ),
  );
  for (const leader of leaders) leader.groupId = leader.id;
  scene.world.groups = leaders.map((leader) => ({
    id: leader.id,
    leader: leader.id,
  }));
  const enemy = ship(scene.world, {
    specKey: "test-ship",
    position: vec(15_000, 60_000, 0),
  });
  return { ...scene, leaders, followers, enemy };
}

/** The think scripts that carry out one step of a sequence. */
function scriptFor(
  scene: TwoLeaderScene,
  step: Step,
): Readonly<Record<number, ThinkScript>> {
  switch (step.kind) {
    case "jump": {
      const leader = scene.leaders[step.leader];
      if (leader === undefined || leader.dead) return {};
      return { [leader.id]: (ctx) => ctx.ctl.exitSystem(ctx.self, 3) };
    }
    case "target":
    case "clear": {
      const follower = scene.followers[step.follower];
      if (follower === undefined || follower.dead) return {};
      const target = step.kind === "target" ? scene.enemy.id : NO_ENTITY;
      return { [follower.id]: (ctx) => ctx.ctl.setTarget(ctx.self, target) };
    }
    case "resume": {
      const follower = scene.followers[step.follower];
      if (follower !== undefined && !follower.dead) {
        avoiding(follower, step.saved ? scene.enemy.id : NO_ENTITY);
        follower.nav.desiredRange = 0;
      }
      return {};
    }
    case "enter": {
      const follower = scene.followers[step.follower];
      if (follower === undefined || follower.dead) return {};
      return { [follower.id]: (ctx) => ctx.ctl.enterWormhole(ctx.self) };
    }
    case "move": {
      const follower = scene.followers[step.follower];
      const leader = scene.leaders.find((l) => l.id === follower?.ownerId);
      if (follower !== undefined && leader !== undefined) {
        follower.position = { ...leader.position };
      }
      return {};
    }
    case "wait":
      return {};
    default: {
      const exhaustive: never = step;
      return exhaustive;
    }
  }
}

/** Every follower's `wormholeSuggested` handler clears its target, as `:5654` does, on odd ticks only. */
function clearingHandlers(
  scene: TwoLeaderScene,
  tick: number,
): Readonly<Record<number, EventScript>> {
  const handler: EventScript = (ctx, event) => {
    if (event.name === "wormholeSuggested" && tick % 2 === 1) {
      ctx.ctl.setTarget(ctx.self, NO_ENTITY);
    }
  };
  return Object.fromEntries(scene.followers.map((f) => [f.id, handler]));
}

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

/** A synthetic handler: runs instead of the priority `onEvent` for its ship. */
type EventScript = (ctx: AiContext, event: AiEvent) => void;

interface TickOptions {
  /** The tick to step (1 by default). */
  readonly tick?: number;
  /** Per-ship handlers that replace the real priority `onEvent`. */
  readonly handlers?: Readonly<Record<number, EventScript>>;
}

/**
 * One world step (at tick 1 by default) with a test module under the priority
 * key that drains after its think (D-16, D-21): a ship's think runs its
 * script; every delivery is logged, then handled by the ship's synthetic
 * handler when it has one, else by the real priority `onEvent`.
 */
function runTick(
  scene: JumpScene,
  scripts: Readonly<Record<number, ThinkScript>>,
  options: TickOptions = {},
): TickResult {
  const results = new Map<EntityId, unknown[]>();
  const delivered: string[] = [];
  const deliveredAt = new Map<EntityId, string[]>();
  scene.player.tick = options.tick ?? 1;
  const handlers = options.handlers ?? {};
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
        const handler = handlers[ctx.self];
        if (handler === undefined) priorityAi.onEvent?.(ctx, event);
        else handler(ctx, event);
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
