// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * A fleeing ship follows only its own leader's wormhole (AI-F2, Phase 26.1
 * plan 26.1-02, D-07).
 *
 * `behaviourFleeCombat` (`oolite-priorityai.js:3261-3281`) flies into a
 * wormhole only when the ship's group has a leader that is not the ship
 * itself (`this.ship.group.leader != this.ship`) and that leader is entering
 * witchspace, and only into the wormhole within 100 m of that leader. A
 * wormhole a group mate opened is not the leader's, so the ship flees as
 * usual. An escort's group is its mother's escort group, led by the mother.
 *
 * Wegolite's departure stand-in retires a jumping ship at once and gives
 * every member of its group a copy of its wormhole (plan 23-19), and the
 * weak `groupLeader` reads a retired leader as none, so the chase reads the
 * group record's raw leader (`groupRecordLeader`). The first case proves the
 * record keeps it. Every expected outcome comes from those Oolite lines.
 */

import { describe, expect, it } from "vitest";

import {
  createPriorityAi,
  priorityAi,
} from "../../../../src/sim/ai/priority.js";
import { behaviourFleeCombat } from "../../../../src/sim/ai/priority/behaviours.js";
import {
  heldWormhole,
  setHeldWormhole,
  writeConstructorState,
} from "../../../../src/sim/ai/priority/state.js";
import type { AiContext } from "../../../../src/sim/ai/types.js";
import { initFlightState } from "../../../../src/sim/flight/state.js";
import type { FlightState } from "../../../../src/sim/flight/state.js";
import { identity, vec } from "../../../../src/sim/math.js";
import type { Vec3 } from "../../../../src/sim/math.js";
import type { NpcStepFacts } from "../../../../src/sim/npc/stats.js";
import { createShipControl } from "../../../../src/sim/world/control-impl.js";
import type { Entity, SpawnInit } from "../../../../src/sim/world/entity.js";
import { NO_ENTITY } from "../../../../src/sim/world/ids.js";
import { stepWorld } from "../../../../src/sim/world/step.js";
import type { AiRegistry } from "../../../../src/sim/world/step.js";
import type { WorldView } from "../../../../src/sim/world/view.js";
import { createWorldView } from "../../../../src/sim/world/view-impl.js";
import { createWorld, spawnEntity } from "../../../../src/sim/world/world.js";
import type { World } from "../../../../src/sim/world/world.js";
import { rowSystemFacts } from "../../../helpers/ai-facts.js";
import { laveFixture } from "../../../helpers/lave.js";

const { layout } = laveFixture();

/** Where the leader flies: 50 km above the witchpoint, far from the station. */
const HERE = vec(0, 50_000, 0);

/** The behaviours of the two outcomes of the flee (`:3274-3284`). */
const INTO_WORMHOLE = "FLY_RANGE_FROM_DESTINATION";
const PLAIN_FLEE = "FLEE_TARGET";

describe("the group record of a leader that jumped out", () => {
  it("should keep the retired leader's id while groupLeader reads none", () => {
    // Arrange
    const scene = groupScene();

    // Act
    jump(scene, scene.leader);

    // Assert
    expect(scene.world.store.get(scene.leader.id)).toBeUndefined();
    expect(
      scene.world.groups.find((record) => record.id === scene.leader.id)
        ?.leader,
    ).toBe(scene.leader.id);
    expect(viewOf(scene).groupLeader(scene.leader.id)).toBe(NO_ENTITY);
  });
});

describe("behaviourFleeCombat and a held wormhole", () => {
  it("should fly a group member into its departed leader's wormhole at seven times its top speed", () => {
    // Arrange
    const scene = groupScene();
    jump(scene, scene.leader);

    // Act
    flee(scene, scene.mate);

    // Assert
    expect(scene.mate.nav.behaviour).toBe(INTO_WORMHOLE);
    expect(scene.mate.nav.destination).toEqual(HERE);
    expect(scene.mate.nav.desiredSpeed).toBeCloseTo(
      7 * (viewOf(scene).ship(scene.mate.id)?.maxSpeed ?? Number.NaN),
      9,
    );
  });

  it("should fly an escort into its departed owner's wormhole", () => {
    // Arrange
    const scene = groupScene();
    jump(scene, scene.leader);

    // Act
    flee(scene, scene.escort);

    // Assert
    expect(scene.escort.nav.behaviour).toBe(INTO_WORMHOLE);
    expect(scene.escort.nav.destination).toEqual(HERE);
  });

  it("should not follow a group mate's wormhole", () => {
    // Arrange: the jumping mate's wormhole goes to its whole group.
    const scene = groupScene();
    jump(scene, scene.jumper);
    expect(heldWormhole(aiOf(scene.mate))?.ref).toBe(scene.jumper.id);

    // Act
    flee(scene, scene.mate);

    // Assert
    expect(scene.mate.nav.behaviour).toBe(PLAIN_FLEE);
  });

  it("should not follow another escort's wormhole", () => {
    // Arrange
    const scene = groupScene();
    jump(scene, scene.jumpingEscort);
    expect(heldWormhole(aiOf(scene.escort))?.ref).toBe(scene.jumpingEscort.id);

    // Act
    flee(scene, scene.escort);

    // Assert
    expect(scene.escort.nav.behaviour).toBe(PLAIN_FLEE);
  });

  it("should not fly the leader into a group mate's wormhole", () => {
    // Arrange
    const scene = groupScene();
    jump(scene, scene.jumper);
    expect(heldWormhole(aiOf(scene.leader))?.ref).toBe(scene.jumper.id);

    // Act
    flee(scene, scene.leader);

    // Assert
    expect(scene.leader.nav.behaviour).toBe(PLAIN_FLEE);
  });

  it("should not fly the leader into a wormhole of its own", () => {
    // Arrange
    const scene = groupScene();
    setHeldWormhole(aiOf(scene.leader), {
      ref: scene.leader.id,
      destination: 3,
      expiry: 60,
      position: HERE,
    });

    // Act
    flee(scene, scene.leader);

    // Assert
    expect(scene.leader.nav.behaviour).toBe(PLAIN_FLEE);
  });
});

// Helpers

interface GroupScene {
  readonly world: World;
  readonly player: FlightState;
  readonly facts: NpcStepFacts;
  /** The group's founder and leader, motored and fuelled, at `HERE`. */
  readonly leader: Entity;
  /** An escort of the leader, without fuel. */
  readonly escort: Entity;
  /** A second escort of the leader, motored and fuelled. */
  readonly jumpingEscort: Entity;
  /** A group member that is no escort, without fuel. */
  readonly mate: Entity;
  /** A second group member that is no escort, motored and fuelled. */
  readonly jumper: Entity;
  /** The next tick to step. */
  tick: number;
}

/**
 * A trader group led by its founder at `HERE`: two escorts and two other
 * members, all within scanner range of the leader; the fuelled ones can
 * jump 3.6 light years to system 3 of the row chart.
 */
function groupScene(): GroupScene {
  const world = createWorld(26_1_02);
  const player = initFlightState(layout);
  player.mode = "inFlight";
  player.position = vec(0, 120_000, 0);
  const leader = ship(world, HERE, { fuel: 70 });
  const member = (dz: number, extra: Partial<SpawnInit>): Entity =>
    ship(world, vec(HERE.x, HERE.y, HERE.z + dz), {
      groupId: leader.id,
      ...extra,
    });
  const escort = member(2_000, { ownerId: leader.id, escortSlot: 0 });
  const jumpingEscort = member(3_000, {
    ownerId: leader.id,
    escortSlot: 1,
    fuel: 70,
  });
  const mate = member(4_000, {});
  const jumper = member(5_000, { fuel: 70 });
  leader.groupId = leader.id;
  world.groups = [{ id: leader.id, leader: leader.id }];
  return {
    world,
    player,
    facts: {
      system: rowSystemFacts(),
      masses: [{ specKey: "adder", mass: 20_000 }],
    },
    leader,
    escort,
    jumpingEscort,
    mate,
    jumper,
    tick: 1,
  };
}

/** A motored trader with a started priority AI. */
function ship(
  world: World,
  position: Vec3,
  extra: Partial<SpawnInit> = {},
): Entity {
  const ai = createPriorityAi("trader", 0);
  writeConstructorState(ai, 7_200);
  const init: SpawnInit = {
    kind: "ship",
    specKey: "adder",
    scanClass: "CLASS_NEUTRAL",
    position,
    orientation: identity(),
    radius: 20,
    speed: 0,
    ai,
    ...extra,
  };
  const result = spawnEntity(world, init, 0);
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

function aiOf(entity: Entity) {
  if (entity.ai === null) throw new Error("the ship has no AI");
  return entity.ai;
}

/**
 * One world step in which `jumper` leaves for system 3 through
 * `exitSystem`; every other ship's think does nothing, and the events go to
 * the real priority handlers.
 */
function jump(scene: GroupScene, jumper: Entity): void {
  scene.player.tick = scene.tick;
  scene.tick += 1;
  const registry: AiRegistry = {
    priority: {
      think: (ctx) => {
        if (ctx.self === jumper.id) ctx.ctl.exitSystem(ctx.self, 3);
      },
      onEvent: (ctx, event) => priorityAi.onEvent?.(ctx, event),
      drainAfterThink: true,
    },
  };
  stepWorld(scene.world, scene.player, layout, 1 / 120, registry, scene.facts);
  if (scene.world.store.get(jumper.id) !== undefined) {
    throw new Error("the jump was refused");
  }
}

function viewOf(scene: GroupScene): WorldView {
  return createWorldView(
    scene.world,
    scene.player,
    layout,
    0,
    undefined,
    scene.facts,
  );
}

/** `behaviourFleeCombat` for `self` at the scene's next tick. */
function flee(scene: GroupScene, self: Entity): void {
  scene.player.tick = scene.tick;
  const view = viewOf(scene);
  const ctx: AiContext = {
    self: self.id,
    view,
    ctl: createShipControl(scene.world, self.id, scene.tick, view),
    ai: aiOf(self),
    random: () => 0.5,
  };
  behaviourFleeCombat(ctx);
}
