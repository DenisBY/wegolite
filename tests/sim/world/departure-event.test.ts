// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The jump-out sim event (Phase 23 D-12, plan 23.1-18): a ship that leaves by
 * witchspace, the leader that opens the wormhole or a follower sucked into
 * it, appears in the step's events as one `shipJumpedOut`, with its position
 * as it leaves and the wormhole's opener, in the order the ships leave. This
 * is where Oolite adds the witchspace jump effect for each ship
 * (`addWitchspaceJumpEffectForShip:`, `WormholeEntity.m:295`). A ship that
 * docks leaves without one.
 *
 * The chart is `ROW_CHART` (`tests/helpers/ai-facts.ts`): from system 0,
 * system 3 lies 3.6 LY away. The `adder` kind has a hyperspace motor.
 */

import { describe, expect, it } from "vitest";

import { createPriorityAi } from "../../../src/sim/ai/priority.js";
import {
  setDockInstruction,
  writeConstructorState,
} from "../../../src/sim/ai/priority/state.js";
import type { AiContext } from "../../../src/sim/ai/types.js";
import type { SimEvent } from "../../../src/sim/events.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import { identity, vec } from "../../../src/sim/math.js";
import type { NpcStepFacts } from "../../../src/sim/npc/stats.js";
import { DT } from "../../../src/sim/time.js";
import type { Entity, SpawnInit } from "../../../src/sim/world/entity.js";
import type { EntityId } from "../../../src/sim/world/ids.js";
import { stepWorld } from "../../../src/sim/world/step.js";
import type { AiRegistry } from "../../../src/sim/world/step.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { rowSystemFacts } from "../../helpers/ai-facts.js";
import {
  laveDockGeometry,
  placeShipInPortFrame,
} from "../../helpers/dock-pose.js";
import { dockingFacts } from "../../helpers/docking-port.js";
import { laveFixture } from "../../helpers/lave.js";

const { layout } = laveFixture();

/** Where the jump scene flies: 50 km above the witchpoint, clear of every mass. */
const HERE = vec(0, 50_000, 0);

describe("shipJumpedOut (D-12)", () => {
  it("should report the leader and each escort as they leave, with their positions, in leaving order", () => {
    // Arrange: two escorts inside the wormhole's reach, a third 5 km out
    const scene = jumpScene();
    const leader = ship(scene.world, { fuel: 70 });
    const near = [vec(60, 50_000, 0), vec(-60, 50_000, 0)];
    const escorts = [...near, vec(5_000, 50_000, 0)].map((position, slot) =>
      ship(scene.world, {
        ownerId: leader.id,
        escortSlot: slot,
        groupId: leader.id,
        position,
      }),
    );
    leader.groupId = leader.id;
    scene.world.groups = [{ id: leader.id, leader: leader.id }];
    const [first, second, late] = escorts;
    if (first === undefined || second === undefined || late === undefined) {
      throw new Error("the scene is missing an escort");
    }

    // Act: the leader jumps on tick 1; the far escort reaches the wormhole on tick 2
    const jumpTick = runTick(scene, 1, {
      [leader.id]: (ctx) => ctx.ctl.exitSystem(ctx.self, 3),
    });
    late.position = vec(0, 50_010, 0);
    const followTick = runTick(scene, 2, {});

    // Assert
    expect(jumpedOut(jumpTick)).toEqual([
      {
        kind: "shipJumpedOut",
        id: leader.id,
        position: HERE,
        wormhole: leader.id,
      },
      {
        kind: "shipJumpedOut",
        id: first.id,
        position: near[0],
        wormhole: leader.id,
      },
      {
        kind: "shipJumpedOut",
        id: second.id,
        position: near[1],
        wormhole: leader.id,
      },
    ]);
    expect(jumpedOut(followTick)).toEqual([
      {
        kind: "shipJumpedOut",
        id: late.id,
        position: vec(0, 50_010, 0),
        wormhole: leader.id,
      },
    ]);
  });

  it("should report nothing for a refused jump", () => {
    // Arrange: 3.5 LY of fuel, the nearest system is 3.6 LY away
    const scene = jumpScene();
    const trader = ship(scene.world, { fuel: 35 });

    // Act
    const events = runTick(scene, 1, {
      [trader.id]: (ctx) => ctx.ctl.exitSystem(ctx.self),
    });

    // Assert
    expect(trader.dead).toBe(false);
    expect(jumpedOut(events)).toEqual([]);
  });

  it("should report nothing when a ship docks", () => {
    // Arrange: a trader on stage 9, 30 m short of the mouth, flying in at 40 m/s
    const world = createWorld(1);
    const player = initFlightState(layout);
    const pose = placeShipInPortFrame(layout, laveDockGeometry(), {
      nosePastPlane: -30,
      forwardSpeed: 40,
    });
    const trader = ship(world, {
      specKey: "cobra3-trader",
      position: pose.position,
      orientation: pose.orientation,
      radius: 72.69734954833984,
      speed: 40,
    });
    trader.nav.desiredSpeed = 40;
    if (trader.ai === null) throw new Error("the trader has no AI");
    setDockInstruction(trader.ai, {
      stage: 9,
      matchRotation: 1,
      speed: 96,
      range: 24,
    });
    const quiet: AiRegistry = {
      priority: { think: () => undefined, onEvent: () => undefined },
    };

    // Act: step until the trader is pulled in (bounded)
    const events: SimEvent[] = [];
    for (let tick = 1; tick <= 600 && !trader.dead; tick += 1) {
      player.tick = tick;
      events.push(
        ...stepWorld(world, player, layout, DT, quiet, dockingFacts()),
      );
    }

    // Assert
    expect(trader.dead).toBe(true);
    expect(events).toContainEqual({ kind: "entityRemoved", id: trader.id });
    expect(jumpedOut(events)).toEqual([]);
  });
});

// Helpers

interface JumpScene {
  readonly world: World;
  readonly player: FlightState;
  readonly facts: NpcStepFacts;
}

/** A fresh world, the player in flight far from the scene, the row chart and the adder's mass. */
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
      masses: [{ specKey: "adder", mass: 20_000 }],
    },
  };
}

/** A live motored ship with a started priority AI at `HERE`. */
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

type ThinkScript = (ctx: AiContext) => unknown;

/** One world step at `tick` whose priority thinks run the given scripts. */
function runTick(
  scene: JumpScene,
  tick: number,
  scripts: Readonly<Record<EntityId, ThinkScript>>,
): SimEvent[] {
  scene.player.tick = tick;
  const registry: AiRegistry = {
    priority: {
      think: (ctx) => {
        scripts[ctx.self]?.(ctx);
      },
      onEvent: () => undefined,
      drainAfterThink: true,
    },
  };
  return stepWorld(
    scene.world,
    scene.player,
    layout,
    1 / 120,
    registry,
    scene.facts,
  );
}

function jumpedOut(
  events: readonly SimEvent[],
): Extract<SimEvent, { kind: "shipJumpedOut" }>[] {
  return events.filter(
    (event): event is Extract<SimEvent, { kind: "shipJumpedOut" }> =>
      event.kind === "shipJumpedOut",
  );
}
