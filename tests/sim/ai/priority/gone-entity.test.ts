// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * A remembered entity that is gone (AI-F1, Phase 26.1 plan 26.1-02, D-06 and
 * D-15).
 *
 * Oolite's `PriorityAIController.prototype.distance` (`oolite-priorityai.js:
 * 780-791`) returns 0 only for a falsy entity; a ship reference whose ship
 * was removed or killed is still truthy, and `distanceTo` converts it to a
 * vector through `JSObjectGetVector` (`OOJSVector.m:456-462`), whose weak
 * reference then answers nil: the zero vector, which is the witchpoint
 * (`src/sim/world/layout.ts`). The reference container confirmed it on Oolite
 * 1.93.1-255 (RESEARCH "Oolite probe (AI-F1)"): a removed or exploded ship
 * read 300 km from an AI whose cached position was 300 km from the origin.
 *
 * So `conditionLosingCombat` (`:1606-1615`) still loses through a dead
 * `oolite_lastFleeing` while the ship is within 1.25 scanner ranges (32 km)
 * of the origin, and no longer does farther away. Every expected value below
 * is worked out from that geometry, never from a run of the port.
 */

import { describe, expect, it } from "vitest";

import { createPriorityAi } from "../../../../src/sim/ai/priority.js";
import { conditionLosingCombat } from "../../../../src/sim/ai/priority/conditions-combat.js";
import { distance } from "../../../../src/sim/ai/priority/engine.js";
import { setRememberedRef } from "../../../../src/sim/ai/priority/helpers.js";
import { writeConstructorState } from "../../../../src/sim/ai/priority/state.js";
import type { AiContext } from "../../../../src/sim/ai/types.js";
import { initFlightState } from "../../../../src/sim/flight/state.js";
import type { FlightState } from "../../../../src/sim/flight/state.js";
import { identity, vec } from "../../../../src/sim/math.js";
import type { Vec3 } from "../../../../src/sim/math.js";
import { createShipControl } from "../../../../src/sim/world/control-impl.js";
import type { Entity, SpawnInit } from "../../../../src/sim/world/entity.js";
import { NO_ENTITY } from "../../../../src/sim/world/ids.js";
import type { EntityId } from "../../../../src/sim/world/ids.js";
import { stepWorld } from "../../../../src/sim/world/step.js";
import { createWorldView } from "../../../../src/sim/world/view-impl.js";
import { createWorld, spawnEntity } from "../../../../src/sim/world/world.js";
import type { World } from "../../../../src/sim/world/world.js";
import { laveFixture } from "../../../helpers/lave.js";

const { layout } = laveFixture();

/** 300 km from the witchpoint: farther than 1.25 scanner ranges (32 km). */
const FAR = vec(300_000, 0, 0);

/** 5 km from the witchpoint: within 1.25 scanner ranges. */
const NEAR = vec(5_000, 0, 0);

describe("distance", () => {
  it("should read 0 for no entity", () => {
    // Arrange
    const scene = combatScene(FAR);

    // Act
    const d = distance(contextOf(scene), NO_ENTITY);

    // Assert
    expect(d).toBe(0);
  });

  it("should read a live entity from the cached position", () => {
    // Arrange: the attacker is 2 km away.
    const scene = combatScene(FAR);

    // Act
    const d = distance(contextOf(scene), scene.attacker);

    // Assert
    expect(d).toBeCloseTo(2_000, 6);
  });

  it("should read a gone entity as the distance from the cached position to the origin", () => {
    // Arrange: the attacker is killed and removed from the store.
    const scene = combatScene(FAR);
    remove(scene.world, scene.attacker);

    // Act
    const d = distance(contextOf(scene), scene.attacker);

    // Assert: |(300000, 0, 0) - (0, 0, 0)|
    expect(d).toBeCloseTo(300_000, 6);
  });
});

describe("conditionLosingCombat with a remembered lastFleeing", () => {
  it("should lose while the remembered attacker is alive and within 1.25 scanner ranges", () => {
    // Arrange
    const scene = combatScene(FAR);

    // Act
    const losing = conditionLosingCombat(contextOf(scene));

    // Assert
    expect(losing).toBe(true);
  });

  it("should not lose with no remembered attacker", () => {
    // Arrange: the same fight with lastFleeing forgotten.
    const scene = combatScene(FAR);
    setRememberedRef(contextOf(scene), "lastFleeing", NO_ENTITY);

    // Act
    const losing = conditionLosingCombat(contextOf(scene));

    // Assert
    expect(losing).toBe(false);
  });

  it("should not lose through a dead attacker remembered 300 km from the witchpoint", () => {
    // Arrange
    const scene = combatScene(FAR);
    remove(scene.world, scene.attacker);

    // Act
    const losing = conditionLosingCombat(contextOf(scene));

    // Assert: the gone attacker reads 300 km away, beyond 32 km.
    expect(losing).toBe(false);
  });

  it("should still lose through a dead attacker while the ship is within 1.25 scanner ranges of the witchpoint", () => {
    // Arrange
    const scene = combatScene(NEAR);
    remove(scene.world, scene.attacker);

    // Act
    const losing = conditionLosingCombat(contextOf(scene));

    // Assert: the gone attacker reads 5 km away, as in Oolite.
    expect(losing).toBe(true);
  });
});

describe("a stepped trader that remembers whom it fled", () => {
  it("should keep fleeing while the remembered attacker lives", () => {
    // Arrange
    const scene = combatScene(FAR);

    // Act
    step(scene);

    // Assert: the trader tree's losing branch, behaviourFleeCombat.
    expect(scene.self.nav.behaviour).toBe("FLEE_TARGET");
  });

  it("should fight back once the remembered attacker died far from the witchpoint", () => {
    // Arrange
    const scene = combatScene(FAR);
    remove(scene.world, scene.attacker);

    // Act
    step(scene);

    // Assert: the next entry, conditionInCombat with
    // behaviourRepelCurrentTarget against the enemy that attacks it.
    expect(scene.self.nav.behaviour).toBe("ATTACK_TARGET");
  });
});

// Helpers

interface CombatScene {
  readonly world: World;
  readonly player: FlightState;
  /** The trader whose AI is under test, at three quarters of its energy. */
  readonly self: Entity;
  /** The ship it remembers as `lastFleeing`, 2 km away. */
  readonly attacker: EntityId;
}

/**
 * A plain trader at `at` attacking an equal enemy 1 km away that attacks it
 * back (red alert, odds 1), remembering a third equal ship 2 km away as the
 * one it fled from. Its AI is started and due to think at tick 1.
 */
function combatScene(at: Vec3): CombatScene {
  const world = createWorld(26_1_02);
  const player = initFlightState(layout);
  player.mode = "inFlight";
  player.position = vec(-1e7, 0, 0);
  const self = ship(world, at);
  const enemy = ship(world, vec(at.x, at.y + 1_000, at.z));
  const attacker = ship(world, vec(at.x, at.y, at.z + 2_000));
  self.energy = (self.maxEnergy * 3) / 4;
  self.nav.targetId = enemy.id;
  self.nav.behaviour = "ATTACK_TARGET";
  enemy.nav.targetId = self.id;
  enemy.nav.behaviour = "ATTACK_TARGET";
  const scene = { world, player, self, attacker: attacker.id };
  setRememberedRef(contextOf(scene), "lastFleeing", attacker.id);
  return scene;
}

/** A trader with a started priority AI, at full energy, due to think at tick 1. */
function ship(world: World, position: Vec3): Entity {
  const ai = createPriorityAi("trader", 1);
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
  };
  const result = spawnEntity(world, init, 0);
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

/** The trader's AI context over a fresh view of the world. */
function contextOf(scene: Omit<CombatScene, "attacker">): AiContext {
  const ai = scene.self.ai;
  if (ai === null) throw new Error("the trader has no AI");
  return {
    self: scene.self.id,
    view: createWorldView(scene.world, scene.player, layout),
    ctl: createShipControl(scene.world, scene.self.id, scene.player.tick),
    ai,
    random: () => 0.5,
  };
}

/** Kill `id` and commit the store, so no body answers for it any more. */
function remove(world: World, id: EntityId): void {
  world.store.kill(id);
  world.store.commit();
}

/** One world step at tick 1 with the real priority AI. */
function step(scene: CombatScene): void {
  scene.player.tick = 1;
  stepWorld(scene.world, scene.player, layout, 1 / 120);
}
