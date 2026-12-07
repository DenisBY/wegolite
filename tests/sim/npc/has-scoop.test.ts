// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Whether an NPC has a scoop is rolled for each ship (AI-12, plan 24-16):
 * Oolite's `oo_fuzzyBooleanForKey:@"has_scoop"` at set-up (`ShipEntity.m:338`),
 * `randf() < probability` (`OOCollectionExtractors.m:1143-1167`).
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { createPriorityAi } from "../../../src/sim/ai/priority.js";
import { TICKS_PER_SECOND } from "../../../src/sim/ai/time.js";
import type { AiComponent } from "../../../src/sim/ai/types.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import { add, identity, vec } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import { npcHasScoop } from "../../../src/sim/npc/stats.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import {
  FAR,
  npcScoopOptions,
  playerInFlight,
  spawnPiece,
  stepScene,
} from "../../helpers/scoop-scenario.js";

const WORLD_SEED = 24;

/*
 * The first draws of the "scoop" forks of WORLD_SEED, worked out from the
 * definitions in `src/sim/rng.ts` outside this code base: 0.1870 for id 101 and
 * 0.9322 for id 102.
 */
const FITTED = 101;
const UNFITTED = 102;

describe("npcHasScoop", () => {
  it("should fit a scoop when the ship's draw is below the probability", () => {
    expect(npcHasScoop(WORLD_SEED, FITTED, 0.5)).toBe(true);
    expect(npcHasScoop(WORLD_SEED, UNFITTED, 0.5)).toBe(false);
  });

  it("should compare the draw itself with the probability", () => {
    expect(npcHasScoop(WORLD_SEED, FITTED, 0.186)).toBe(false);
    expect(npcHasScoop(WORLD_SEED, FITTED, 0.188)).toBe(true);
    expect(npcHasScoop(WORLD_SEED, UNFITTED, 0.932)).toBe(false);
    expect(npcHasScoop(WORLD_SEED, UNFITTED, 0.933)).toBe(true);
  });

  it("should fit about 95 of 100 ships of a kind with has_scoop 0.95", () => {
    const ids = Array.from({ length: 2_000 }, (_, index) => 101 + index);

    const fitted = ids.filter((id) => npcHasScoop(WORLD_SEED, id, 0.95));

    // 1900 expected, with a standard deviation of 9.7.
    expect(fitted.length).toBeGreaterThan(1_850);
    expect(fitted.length).toBeLessThan(1_950);
  });

  it("should always fit a ship at 1, never one at 0, and answer the same twice", () => {
    fc.assert(
      fc.property(
        fc.nat({ max: 0xffffffff }),
        fc.nat({ max: 0xffffffff }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (worldSeed, id, probability) => {
          expect(npcHasScoop(worldSeed, id, 1)).toBe(true);
          expect(npcHasScoop(worldSeed, id, 0)).toBe(false);
          expect(npcHasScoop(worldSeed, id, probability)).toBe(
            npcHasScoop(worldSeed, id, probability),
          );
        },
      ),
    );
  });
});

describe("two pirate Boas, of which one rolled a scoop (has_scoop 0.75)", () => {
  it("should go after a pod and scoop it only with the scoop", () => {
    const scene = boaScene((tick) => createPriorityAi("pirate", tick));
    const salvage = { commodity: "gold", amount: 7, velocity: vec(6, 0, 8) };
    const forFitted = scene.podBy(scene.fitted, vec(600, 150, -2_500), salvage);
    const forUnfitted = scene.podBy(
      scene.unfitted,
      vec(600, 150, -2_500),
      salvage,
    );
    let unfittedCollected = false;

    for (let tick = 0; tick < 120 * TICKS_PER_SECOND; tick += 1) {
      scene.step();
      unfittedCollected ||= scene.unfitted.nav.behaviour === "COLLECT_TARGET";
      if (forFitted.dead) break;
    }

    expect(scene.fitted.holdScooped).toEqual([
      { commodity: "gold", amount: 7 },
    ]);
    expect(unfittedCollected).toBe(false);
    expect(forUnfitted.dead).toBe(false);
  });

  it("should take in a pod that drifts into it only with the scoop, and ram it without", () => {
    const scene = boaScene();
    const ahead = vec(0, 3, -120);
    // Slow enough for the tractor to catch, fast enough for a ram to destroy.
    const drifting = { velocity: vec(0, 0, 60) };
    const forFitted = scene.podBy(scene.fitted, ahead, drifting);
    const forUnfitted = scene.podBy(scene.unfitted, ahead, drifting);
    let unfittedTowed = false;

    for (let tick = 0; tick < 20 * TICKS_PER_SECOND; tick += 1) {
      scene.step();
      unfittedTowed ||= forUnfitted.nav.behaviour === "TRACTORED";
    }

    expect(forFitted.dead).toBe(true);
    expect(scene.fitted.holdScooped).toEqual([
      { commodity: "food", amount: 1 },
    ]);
    expect(unfittedTowed).toBe(false);
    expect(forUnfitted.dead).toBe(true);
    expect(scene.unfitted.holdScooped).toEqual([]);
  });
});

// Helpers

interface BoaScene {
  readonly fitted: Entity;
  readonly unfitted: Entity;
  /** A pod `offset` from where `ship` is now (-z is ahead). */
  readonly podBy: (
    ship: Entity,
    offset: Vec3,
    init: Parameters<typeof spawnPiece>[2],
  ) => Entity;
  readonly step: () => void;
}

/**
 * Two ships of one kind in one world, far out of each other's scan and the
 * player's: the first gets the id `FITTED`, the second `UNFITTED`.
 */
function boaScene(ai?: (tick: number) => AiComponent): BoaScene {
  const world = createWorld(WORLD_SEED);
  const player = playerInFlight();
  const combat = createPlayerCombatState();
  const options = npcScoopOptions();
  const radius = options.combat?.hulls?.get("boa-pirate")?.collisionRadius;
  if (radius === undefined) throw new Error("no hull boa-pirate");
  const spawn = (id: number, offset: Vec3): Entity => {
    const result = spawnEntity(
      world,
      {
        kind: "ship",
        specKey: "boa-pirate",
        scanClass: "CLASS_NEUTRAL",
        position: add(FAR, offset),
        orientation: identity(),
        radius,
        maxEnergy: 450,
        role: "pirate",
        ...(ai === undefined ? {} : { ai: ai(player.tick) }),
      },
      0,
    );
    if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
    expect(result.entity.id).toBe(id);
    return result.entity;
  };
  return {
    fitted: spawn(FITTED, vec(0, 0, -60_000)),
    unfitted: spawn(UNFITTED, vec(0, 0, -260_000)),
    podBy: (ship, offset, init) => {
      const pod = spawnPiece(world, vec(0, 0, 0), init);
      pod.position = add(ship.position, offset);
      return pod;
    },
    step: () => {
      stepScene(player, world, combat, options);
    },
  };
}
