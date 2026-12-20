// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The abandonment's bounds over arbitrary fights (plan 32-07, AI-10, AI-17):
 * world seeds, ship ids, ticks, energies, damages, pod chances and a world
 * with or without room for a capsule.
 *
 * - A ship is fitted at every chance above one it is fitted at (one roll per
 *   ship, compared with the chance).
 * - A ship that keeps an eighth of its energy and twice the hit's damage never
 *   abandons (`ShipEntity.m:11569`).
 * - A step launches at most one capsule, only out of a ship the rule allows,
 *   and a step that launches none is the step without the ejection facts: the
 *   same world hash and the same next id.
 * - However long a crippled ship is shot at it abandons at most once, and the
 *   capsule's crew is a record the save format accepts.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { createTestPilotAi } from "../../../src/sim/ai/pilots/test-pilot.js";
import { AI_REGISTRY } from "../../../src/sim/ai/registry.js";
import type { HitRecord } from "../../../src/sim/combat/ledger.js";
import { DEFAULT_LASER_MOUNTS } from "../../../src/sim/combat/mounts.js";
import { resolveShots } from "../../../src/sim/combat/step.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import type { StepOptions } from "../../../src/sim/flight/step.js";
import { identity, vec } from "../../../src/sim/math.js";
import type { AiShipKind, NpcStepFacts } from "../../../src/sim/npc/stats.js";
import { DT } from "../../../src/sim/time.js";
import { npcHasEscapePod } from "../../../src/sim/world/abandon.js";
import {
  ESCAPE_CAPSULE_KEY,
  isEscapeCapsule,
} from "../../../src/sim/world/capsule.js";
import type { CapsuleModel } from "../../../src/sim/world/capsule.js";
import { isCrewRecord } from "../../../src/sim/world/crew.js";
import { DEBRIS_ENTITY_LIMIT } from "../../../src/sim/world/debris.js";
import type { DebrisContent } from "../../../src/sim/world/debris.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import { hashWorld } from "../../../src/sim/world/serialize.js";
import type { AiRegistry } from "../../../src/sim/world/step.js";
import {
  createWorld,
  liveEntityCount,
  spawnEntity,
} from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { rowSystemFacts } from "../../helpers/ai-facts.js";
import { committedCrewContent } from "../../helpers/crew-content.js";
import { debrisFixtureWithBoxes } from "../../helpers/debris-fixture.js";
import { laveFixture } from "../../helpers/lave.js";
import { realNpcFlightTable } from "../../helpers/npc-flight.js";
import { FAR, playerInFlight } from "../../helpers/scoop-scenario.js";

describe("npcHasEscapePod", () => {
  it("should always keep a ship fitted at a chance above one it is fitted at", () => {
    fc.assert(
      fc.property(setting, chance, chance, (where, a, b) => {
        // Arrange
        const { world, trader } = duel({ ...where, maxEnergy: 200 });
        const [lower, higher] = a <= b ? [a, b] : [b, a];

        // Act
        const atLower = npcHasEscapePod(world, trader, kindsWith(lower));
        const atHigher = npcHasEscapePod(world, trader, kindsWith(higher));

        // Assert
        expect(atLower && !atHigher).toBe(false);
      }),
    );
  });
});

describe("resolveShots with the ejection facts", () => {
  it("should never launch a capsule out of a ship that keeps an eighth of its energy and twice the hit's damage", () => {
    fc.assert(
      fc.property(
        setting,
        fc.nat(),
        energy,
        fc.double({ min: 0.13, max: 0.6, noNaN: true }),
        fc.double({ min: 0.01, max: 0.99, noNaN: true }),
        (where, tick, maxEnergy, kept, share) => {
          // Arrange: the hit leaves `kept` of the energy and was at most half
          // of what it left, on a ship that is certain to carry a pod.
          const scene = duel({ ...where, maxEnergy });
          const left = maxEnergy * kept;
          const damage = (left / 2) * share;
          scene.trader.energy = left + damage;

          // Act
          strike(scene, tick, [damage], 1);

          // Assert
          expect(capsulesOf(scene.world)).toEqual([]);
        },
      ),
    );
  });

  it("should launch at most one capsule, only when the rule allows, and otherwise step as without the ejection facts", () => {
    // Arrange
    let launches = 0;

    fc.assert(
      fc.property(
        setting,
        fc.nat(),
        energy,
        fc.double({ min: 0.01, max: 1, noNaN: true }),
        fc.array(fc.double({ min: 0.001, max: 1, noNaN: true }), {
          minLength: 1,
        }),
        fc.oneof(fc.constant(1), chance),
        fc.boolean(),
        (where, tick, maxEnergy, start, shares, podChance, crowded) => {
          // Arrange: the same fight twice, with and without the facts.
          const damages = shares.map((share) => share * maxEnergy);
          const stage = (): Duel => {
            const scene = duel({ ...where, maxEnergy });
            scene.trader.energy = start * maxEnergy;
            if (crowded) fillToDebrisLimit(scene.world);
            return scene;
          };
          const scene = stage();
          const twin = stage();

          // Act
          strike(scene, tick, damages, podChance);
          strike(twin, tick, damages);

          // Assert
          const pods = capsulesOf(scene.world);
          launches += pods.length;
          expect(pods.length).toBeLessThanOrEqual(1);
          if (pods.length === 1) {
            expect(crowded).toBe(false);
            expect(podChance).toBeGreaterThan(0);
            expect(
              someHitQualifies(start * maxEnergy, maxEnergy, damages),
            ).toBe(true);
          } else {
            expect(scene.world.store.nextId).toBe(twin.world.store.nextId);
            expect(hashWorld(scene.player, scene.world)).toBe(
              hashWorld(twin.player, twin.world),
            );
          }
        },
      ),
      { numRuns: 300 },
    );

    // Assert: not vacuous, some of the fights end in a capsule.
    expect(launches).toBeGreaterThan(0);
  });

  it("should abandon a crippled ship at most once however long it is shot at, with a crew record that holds", () => {
    // Arrange
    let abandoned = 0;

    fc.assert(
      fc.property(setting, fc.nat(), (where, firstTick) => {
        // Arrange: 10 of 200 energy and a pod for certain.
        const scene = duel({ ...where, maxEnergy: 200 });
        scene.trader.energy = 10;

        // Act: forty ticks, one light hit on each.
        for (let i = 0; i < 40; i += 1) {
          strike(scene, firstTick + i, [0.001], 1);
        }

        // Assert
        const pods = capsulesOf(scene.world);
        expect(pods.length).toBeLessThanOrEqual(1);
        for (const pod of pods) {
          expect(isCrewRecord(pod.crew)).toBe(true);
          expect(scene.trader).toMatchObject({
            hulk: true,
            escapePodsLaunched: 1,
          });
        }
        abandoned += pods.length;
      }),
    );

    // Assert: not vacuous, one roll in four passes.
    expect(abandoned).toBeGreaterThan(0);
  });
});

// Helpers

const { layout } = laveFixture();

/** A pod chance (`has_escape_pod`), a fuzzy boolean of 0 to 1. */
const chance = fc.double({ min: 0, max: 1, noNaN: true });

/** A ship's energy bank. */
const energy = fc.double({ min: 1, max: 1_000, noNaN: true });

/** Where a fight happens: the world seed, and the ships spawned before the trader, which move its id. */
const setting = fc.record({
  seed: fc.integer({ min: 0, max: 0xffff_ffff }),
  earlier: fc.nat({ max: 20 }),
});

/** The compiled capsule's facts (`tests/contract/capsule-model.test.ts` pins them). */
const CAPSULE: CapsuleModel = {
  key: ESCAPE_CAPSULE_KEY,
  mass: 618.8812255859375,
  radius: 5.892836570739746,
  maxEnergy: 25,
  energyRechargeRate: 2,
  heatInsulation: 1,
  scanClass: "CLASS_CARGO",
  thrust: 5,
  maxSpeed: 50,
};

const DEBRIS: DebrisContent = { ...debrisFixtureWithBoxes(), capsule: CAPSULE };
const FLIGHT = realNpcFlightTable();
const CREW = committedCrewContent();

/** Every ship flies an AI that hears events and does nothing. */
const REGISTRY: AiRegistry = {
  ...AI_REGISTRY,
  "test-pilot": { think: () => undefined, onEvent: () => undefined },
};

const WITHOUT_EJECTION: StepOptions = {
  combat: { mounts: DEFAULT_LASER_MOUNTS, debris: DEBRIS },
};

const WITH_EJECTION: StepOptions = {
  combat: {
    mounts: DEFAULT_LASER_MOUNTS,
    debris: DEBRIS,
    ejection: { crew: CREW },
  },
};

interface Duel {
  readonly world: World;
  readonly player: FlightState;
  readonly trader: Entity;
  readonly pirate: Entity;
}

/** The Cobra trader's kind with the pod chance `podChance`. */
function kindsWith(podChance: number): readonly AiShipKind[] {
  return [
    {
      specKey: "cobra3-trader",
      maxCargo: 0,
      hasScoop: 0,
      hyperspaceMotor: true,
      weaponFacings: 1,
      turretCount: 0,
      missileCapacity: 0,
      weapons: {
        fore: "EQ_WEAPON_PULSE_LASER",
        aft: "EQ_WEAPON_NONE",
        port: "EQ_WEAPON_NONE",
        starboard: "EQ_WEAPON_NONE",
      },
      hasEscapePod: podChance,
    },
  ];
}

function spawnShip(world: World, z: number, specKey: string): Entity {
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey,
      scanClass: "CLASS_NEUTRAL",
      position: vec(FAR.x, FAR.y, FAR.z - z),
      orientation: identity(),
      radius: 72,
      // No recharge, so a ship's energy is what a case stages and its hits take.
      energyRechargeRate: 0,
      ai: createTestPilotAi(0),
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

/**
 * A Cobra trader of `maxEnergy` and the Mamba that shoots it, after `earlier`
 * other ships, in a world of `seed`.
 */
function duel(staged: {
  seed: number;
  earlier: number;
  maxEnergy: number;
}): Duel {
  const world = createWorld(staged.seed);
  for (let i = 0; i < staged.earlier; i += 1) {
    spawnShip(world, 100_000 + 1_000 * i, "adder");
  }
  const trader = spawnShip(world, 3_000, "cobra3-trader");
  trader.maxEnergy = staged.maxEnergy;
  trader.energy = staged.maxEnergy;
  const pirate = spawnShip(world, 6_000, "mamba");
  return { world, player: playerInFlight(), trader, pirate };
}

/**
 * One combat step on `tick`: the pirate hits the trader for each of `damages`.
 * With `podChance` the step has the ejection facts and the trader's kind that
 * chance of a pod; without it the step has no ejection facts.
 */
function strike(
  scene: Duel,
  tick: number,
  damages: readonly number[],
  podChance?: number,
): void {
  const records: HitRecord[] = damages.map((amount) => ({
    kind: "laser",
    source: scene.pirate.id,
    target: scene.trader.id,
    amount,
    sourcePosition: scene.pirate.position,
  }));
  const npc: NpcStepFacts = {
    flight: FLIGHT,
    debris: DEBRIS,
    system: {
      ...rowSystemFacts(),
      shipKinds: kindsWith(podChance ?? 0),
    },
  };
  scene.player.tick = tick;
  resolveShots(
    scene.world,
    true,
    scene.player,
    undefined,
    [],
    podChance === undefined ? WITHOUT_EJECTION : WITH_EJECTION,
    DT,
    layout,
    REGISTRY,
    undefined,
    records,
    npc,
  );
}

function capsulesOf(world: World): Entity[] {
  return world.store.live.filter((entity) => isEscapeCapsule(entity));
}

/**
 * Whether some hit of `damages`, taken in order from `start`, leaves the ship
 * alive and low: below an eighth of `maxEnergy`, or below 64 and below twice
 * that hit's damage (`ShipEntity.m:11569`). A hit after a lethal one is not
 * taken.
 */
function someHitQualifies(
  start: number,
  maxEnergy: number,
  damages: readonly number[],
): boolean {
  let left = start;
  for (const damage of damages) {
    left -= damage;
    if (!(left > 0)) return false;
    if (left < maxEnergy / 8 || (left < 64 && left < damage * 2)) return true;
  }
  return false;
}

/** Fill the world with inert pieces until the debris gate refuses the next. */
function fillToDebrisLimit(world: World): void {
  for (let i = 0; liveEntityCount(world) < DEBRIS_ENTITY_LIMIT; i += 1) {
    const result = spawnEntity(
      world,
      {
        kind: "cargo",
        specKey: "filler",
        scanClass: "CLASS_CARGO",
        position: vec(-1e6, 1000 * (i + 1), 0),
        orientation: identity(),
        radius: 1,
        ai: null,
      },
      0,
    );
    if (!result.ok) throw new Error(`filler refused: ${result.reason}`);
  }
}
