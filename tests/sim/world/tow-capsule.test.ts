// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * An escape capsule let go of a tow (AI-17, plan 32-08), through the real
 * `stepSim`: Oolite's tractor lets it go when the hold is full, the hauler is
 * gone or it is out of range (`ShipEntity.m:3767-3794`, `2395-2405`), and then
 * sets its owner to itself (`setOwner:self`, `3787`; Wegolite's self-owner is
 * `NO_ENTITY`) and pops the null AI back to the capsule's script, rebuilt from
 * its file name (`AI.m:237-262`, `ShipEntityAI.m:265-282`). A cargo pod let go
 * keeps no AI and its owner.
 */

import { describe, expect, it } from "vitest";

import { createShuttleAi } from "../../../src/sim/ai/priority.js";
import { SHUTTLE_TREE_ID } from "../../../src/sim/ai/priority/trees.js";
import { TEST_CAPSULE_CREWS } from "../../../src/sim/ai/test-spawn.js";
import {
  PLAYER_SCOOP_POSITION,
  scoopIn,
} from "../../../src/sim/combat/scoop.js";
import type { ScoopFitting } from "../../../src/sim/combat/scoop.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import type { StepOptions } from "../../../src/sim/flight/step.js";
import { add, identity, length, vec } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import { PLAYER_COLLISION_RADIUS_M } from "../../../src/sim/npc/stats.js";
import {
  ESCAPE_CAPSULE_KEY,
  spawnCapsule,
} from "../../../src/sim/world/capsule.js";
import type { CapsuleModel } from "../../../src/sim/world/capsule.js";
import type { CrewRecord } from "../../../src/sim/world/crew.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import { NO_ENTITY, PLAYER_ID } from "../../../src/sim/world/ids.js";
import type { EntityId } from "../../../src/sim/world/ids.js";
import {
  createWorld,
  killEntity,
  spawnEntity,
} from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { debrisFixture } from "../../helpers/debris-fixture.js";
import {
  FAR,
  npcScoopOptions,
  playerInFlight,
  spawnPiece,
  stepScene,
  workingScoop,
} from "../../helpers/scoop-scenario.js";

/** The compiled capsule's facts (`tests/contract/capsule-model.test.ts` pins them). */
const MODEL: CapsuleModel = {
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

const CREW: CrewRecord = TEST_CAPSULE_CREWS[1] ?? fail("no test crew");

/** 40 m below the scoop: out of its reach, well inside the tractor's range. */
const IN_RANGE = add(PLAYER_SCOOP_POSITION, vec(0, -40, 0));

/** Just past the tractor's range from the scoop (`ShipEntity.m:3767`). */
const OUT_OF_RANGE = add(
  PLAYER_SCOOP_POSITION,
  vec(0, -(PLAYER_COLLISION_RADIUS_M + MODEL.radius + 250 + 1), 0),
);

describe("a capsule let go of a tow", () => {
  it("flies again with a fresh shuttle AI and no owner when the hold is full", () => {
    const scene = sceneWith(workingScoop(2));
    scene.combat.hold = [
      { commodity: "food", amount: 1 },
      { commodity: "food", amount: 1 },
    ];
    const capsule = scene.towedByPlayer(IN_RANGE, {
      ownerId: 77,
      ai: shuttleBoundFor(5),
    });

    scene.step();

    expectLetGo(capsule, scene.tick());
  });

  it("flies again with a fresh shuttle AI and no owner when it is out of range", () => {
    const scene = sceneWith(workingScoop());
    const capsule = scene.towedByPlayer(OUT_OF_RANGE, { ownerId: 77 });

    scene.step();

    expectLetGo(capsule, scene.tick());
  });

  it("flies again with a fresh shuttle AI and no owner when its hauler has left", () => {
    const scene = sceneWith(workingScoop());
    const hauler = scene.ship({ hulk: false });
    const capsule = scene.capsule(IN_RANGE, { ownerId: hauler.id });
    scoopIn(scene.world, capsule, hauler.id, () => undefined);
    killEntity(scene.world, hauler.id);

    scene.step();

    expectLetGo(capsule, scene.tick());
  });

  it("is braked again once let go", () => {
    const scene = sceneWith(workingScoop());
    const capsule = scene.towedByPlayer(OUT_OF_RANGE, {
      velocity: vec(0, 0, 20),
    });
    scene.step();
    expect(capsule.nav.behaviour).toBe("IDLE");
    const before = length(capsule.velocity);

    scene.step();

    expect(length(capsule.velocity)).toBeLessThan(before);
  });

  it("names neither its hauler nor the hulk it left as its owner, and the hulk owns no ship", () => {
    // The tow made its hauler its owner (`getTractoredBy:`, `ShipEntity.m:11220`).
    const scene = sceneWith(workingScoop());
    const hulk = scene.ship({ hulk: true });
    const capsule = scene.towedByPlayer(OUT_OF_RANGE, { ownerId: hulk.id });
    expect(capsule.ownerId).toBe(PLAYER_ID);

    scene.step();

    expect(capsule.ownerId).toBe(NO_ENTITY);
    expect(owned(scene.world, hulk.id)).toEqual([]);
  });
});

describe("a cargo pod let go of a tow", () => {
  it("keeps no AI and its owner", () => {
    const scene = sceneWith(workingScoop());
    const pod = spawnPiece(scene.world, OUT_OF_RANGE);
    pod.ownerId = 77;
    scoopIn(scene.world, pod, PLAYER_ID, () => undefined);

    scene.step();

    expect(pod.nav).toMatchObject({ behaviour: "IDLE", targetId: NO_ENTITY });
    expect(pod.ai).toBeNull();
    expect(pod.ownerId).toBe(77);
  });
});

// Helpers

function fail(message: string): never {
  throw new Error(message);
}

/** Let go on `tick`: idle, no target, no owner and a new shuttle AI due next. */
function expectLetGo(capsule: Entity, tick: number): void {
  expect(capsule.dead).toBe(false);
  expect(capsule.nav).toMatchObject({
    behaviour: "IDLE",
    targetId: NO_ENTITY,
  });
  expect(capsule.ownerId).toBe(NO_ENTITY);
  expect(capsule.ai?.params["tree"]).toBe(SHUTTLE_TREE_ID);
  expect(capsule.ai?.nextThinkTick).toBe(tick + 1);
  // A fresh record: nothing of the AI it had before the tow survives.
  expect(capsule.ai).toEqual(createShuttleAi(tick + 1));
}

/** The live ships whose owner is `id`. */
function owned(world: World, id: EntityId): EntityId[] {
  return world.store.live
    .filter((entity) => !entity.dead && entity.ownerId === id)
    .map((entity) => entity.id);
}

/** The NPC scoop options with the capsule's facts in the debris content. */
function capsuleOptions(scoop: ScoopFitting): StepOptions {
  const options = npcScoopOptions(scoop);
  const combat = options.combat ?? fail("the scoop options have no combat");
  return {
    ...options,
    combat: { ...combat, debris: { ...debrisFixture(), capsule: MODEL } },
  };
}

interface CapsuleInit {
  readonly ownerId?: EntityId;
  readonly velocity?: Vec3;
  readonly ai?: Entity["ai"];
}

/** A shuttle AI that has already chosen station `station` (`stn`). */
function shuttleBoundFor(station: EntityId): Entity["ai"] {
  const ai = createShuttleAi(0);
  return { ...ai, params: { ...ai.params, stn: station } };
}

/** A player in flight at rest with `scoop`, and its world. */
function sceneWith(scoop: ScoopFitting) {
  const player = playerInFlight();
  const world = createWorld(7);
  const combat = createPlayerCombatState();
  const options = capsuleOptions(scoop);
  const capsule = (offset: Vec3, init: CapsuleInit = {}): Entity => {
    const id = spawnCapsule(world, MODEL, {
      position: add(FAR, offset),
      orientation: identity(),
      velocity: init.velocity ?? vec(0, 0, 0),
      tick: 0,
      crew: CREW,
      ownerId: init.ownerId ?? NO_ENTITY,
      temperature: 0,
      ai: init.ai ?? null,
    });
    return world.store.get(id) ?? fail("the capsule was refused");
  };
  return {
    world,
    combat,
    capsule,
    towedByPlayer: (offset: Vec3, init?: CapsuleInit): Entity => {
      const towed = capsule(offset, init);
      scoopIn(world, towed, PLAYER_ID, () => undefined);
      return towed;
    },
    ship: ({ hulk }: { readonly hulk: boolean }): Entity => {
      const result = spawnEntity(
        world,
        {
          kind: "ship",
          specKey: "cobra3-pirate",
          scanClass: "CLASS_NEUTRAL",
          position: add(FAR, vec(0, 5_000, 0)),
          orientation: identity(),
          radius: 40,
          maxEnergy: 256,
          ...(hulk ? { hulk: true } : {}),
        },
        0,
      );
      if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
      return result.entity;
    },
    step: () => stepScene(player, world, combat, options),
    tick: () => player.tick,
  };
}
