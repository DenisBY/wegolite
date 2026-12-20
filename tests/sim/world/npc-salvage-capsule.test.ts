// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * NPC salvagers and escape capsules (AI-17, plan 32-08): Oolite's salvage test
 * reads `CLASS_CARGO` with a commodity (`oolite-priorityai.js:2331-2336`), and
 * a capsule is `CLASS_CARGO` with one unit of slaves, so a pirate with a scoop
 * goes for it like any pod; the scooped capsule's crew stays with its hold
 * entry (`scoopUp:`, `ShipEntity.m:11244-11378`), through a save and a load.
 * The whole-game case runs the real pirate tree through `stepSim`.
 */

import { describe, expect, it } from "vitest";

import { createPriorityAi } from "../../../src/sim/ai/priority.js";
import { TICKS_PER_SECOND } from "../../../src/sim/ai/time.js";
import { TEST_CAPSULE_CREWS } from "../../../src/sim/ai/test-spawn.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import type { StepOptions } from "../../../src/sim/flight/step.js";
import { add, identity, vec } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import { npcStepFactsFor } from "../../../src/sim/sim.js";
import {
  ESCAPE_CAPSULE_KEY,
  spawnCapsule,
} from "../../../src/sim/world/capsule.js";
import type { CapsuleModel } from "../../../src/sim/world/capsule.js";
import type { CrewRecord } from "../../../src/sim/world/crew.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import { NO_ENTITY } from "../../../src/sim/world/ids.js";
import { npcHoldScoop } from "../../../src/sim/world/npc-hold.js";
import {
  parseWorldSnapshot,
  restoreWorld,
  snapshotWorld,
} from "../../../src/sim/world/snapshot.js";
import { createWorldView } from "../../../src/sim/world/view-impl.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { debrisFixture } from "../../helpers/debris-fixture.js";
import { laveFixture } from "../../helpers/lave.js";
import {
  FAR,
  npcScoopOptions,
  playerInFlight,
  stepScene,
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

const { layout } = laveFixture();

/** Out of the player's scan. */
const PLACE = vec(0, 0, -60_000);

describe("an escape capsule in an NPC's view", () => {
  it("is a cargo body with one unit of slaves", () => {
    const world = createWorld(24);
    const capsule = capsuleAt(world, vec(0, 0, -2_500));
    const facts = npcStepFactsFor(options(), createPlayerCombatState());

    const view = createWorldView(
      world,
      playerInFlight(),
      layout,
      0,
      undefined,
      facts,
    );

    expect(view.body(capsule.id)).toMatchObject({
      scanClass: "CLASS_CARGO",
      commodity: "slaves",
      escapeCapsule: true,
    });
  });
});

describe("a pirate with a scoop and an escape capsule", () => {
  it("flies to it and scoops it into the front of its hold with a copy of its crew", () => {
    const scene = pirateScene();
    scene.pirate.holdScooped = [{ commodity: "textiles", amount: 1 }];
    const capsule = capsuleAt(scene.world, vec(600, 150, -2_500));
    const aboard = capsule.crew;

    scene.stepUntil(
      () =>
        scene.pirate.nav.behaviour === "COLLECT_TARGET" &&
        scene.pirate.nav.targetId === capsule.id,
      10,
    );
    scene.stepUntil(() => capsule.dead, 120);

    expect(scene.pirate.holdScooped).toEqual([
      { commodity: "slaves", amount: 1, crew: CREW },
      { commodity: "textiles", amount: 1 },
    ]);
    expect(scene.pirate.holdScooped[0]?.crew).not.toBe(aboard);
  });

  it("keeps the crew of its hold through a save and a load", () => {
    const scene = pirateScene();
    const capsule = capsuleAt(scene.world, vec(0, 0, -2_500));
    scene.stepUntil(() => capsule.dead, 120);

    const restored = restoreWorld(
      parseWorldSnapshot(
        JSON.parse(JSON.stringify(snapshotWorld(scene.world))),
      ),
    );

    expect(restored.store.get(scene.pirate.id)?.holdScooped).toEqual([
      { commodity: "slaves", amount: 1, crew: CREW },
    ]);
  });
});

describe("npcHoldScoop", () => {
  it("stores a copy of a pod's crew, and no crew key for a pod with none", () => {
    const ship: Pick<Entity, "cargo" | "holdScooped" | "holdDumped"> = {
      cargo: 0,
      holdScooped: [],
      holdDumped: 0,
    };

    npcHoldScoop(ship, { commodity: "slaves", amount: 1, crew: CREW });
    npcHoldScoop(ship, { commodity: "food", amount: 2 });

    expect(ship.holdScooped).toEqual([
      { commodity: "food", amount: 2 },
      { commodity: "slaves", amount: 1, crew: CREW },
    ]);
    expect(ship.holdScooped[0]).not.toHaveProperty("crew");
    expect(ship.holdScooped[1]?.crew).not.toBe(CREW);
  });
});

// Helpers

function fail(message: string): never {
  throw new Error(message);
}

/** The NPC scoop options with the capsule's facts in the debris content. */
function options(): StepOptions {
  const base = npcScoopOptions();
  const combat = base.combat ?? fail("the scoop options have no combat");
  return {
    ...base,
    combat: { ...combat, debris: { ...debrisFixture(), capsule: MODEL } },
  };
}

/** A capsule at rest `offset` from the pirate's start, with no AI. */
function capsuleAt(world: World, offset: Vec3): Entity {
  const id = spawnCapsule(world, MODEL, {
    position: add(FAR, add(PLACE, offset)),
    orientation: identity(),
    velocity: vec(0, 0, 0),
    tick: 0,
    crew: CREW,
    ownerId: NO_ENTITY,
    temperature: 0,
    ai: null,
  });
  return world.store.get(id) ?? fail("the capsule was refused");
}

/** A lone pirate with the real pirate tree, far from everything. */
function pirateScene() {
  const world = createWorld(24);
  const player = playerInFlight();
  const combat = createPlayerCombatState();
  const stepOptions = options();
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey: "cobra3-pirate",
      scanClass: "CLASS_NEUTRAL",
      position: add(FAR, PLACE),
      orientation: identity(),
      radius: 40,
      maxEnergy: 256,
      role: "pirate",
      ai: createPriorityAi("pirate", player.tick),
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  const pirate = result.entity;
  const step = (): void => {
    stepScene(player, world, combat, stepOptions);
  };
  return {
    world,
    pirate,
    stepUntil: (done: () => boolean, seconds: number): void => {
      for (let tick = 0; tick < seconds * TICKS_PER_SECOND; tick += 1) {
        step();
        if (done()) return;
      }
      throw new Error(`not within ${String(seconds)} s`);
    },
  };
}
