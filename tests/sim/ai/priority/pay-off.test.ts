// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Buying a pirate off with cargo (Phase 24, LAW-06, plan 24-13), through the
 * real `stepSim`. The expected outcomes are Oolite's rules
 * (`oolite-priorityai.js`, pin 7437f22):
 *
 * - a losing trader that can pay dumps the demanded pods
 *   (`behaviourPayOffPirates`, `:3455-3462`), the first at once and one every
 *   0.75 s after it (`ShipDumpCargo`, `OOJSShip.m:2157-2190`);
 * - a pirate counts each pod dumped within the dumper's scan
 *   (`cargoDumpedNearby`, `:4998-5010`), and its demand is met when
 *   `demand <= count` (`conditionCargoDemandsMet`, `:2028-2086`);
 * - below the demand the tree's false branch attacks on
 *   (`behaviourDestroyCurrentTarget`); at the demand its true branch only fights
 *   a target that is still aggressive, and a fleeing ship is not
 *   (`conditionInCombatWithHostiles`, `:1525-1570`; `isAggressive`,
 *   `:1030-1037`), so the pirate breaks off at its next reconsideration. The
 *   player flees when it dumps cargo at speed without having fired
 *   (`PlayerEntity.m:3086-3093`).
 */

import { describe, expect, it } from "vitest";

import { aiSystemFactsFor } from "../../../../src/app/session/step-options.js";
import { createPriorityAi } from "../../../../src/sim/ai/priority.js";
import {
  addDefenseTarget,
  cargoDemand,
  setCargoDemand,
  setPrimaryAggressor,
} from "../../../../src/sim/ai/priority/state.js";
import { TICKS_PER_SECOND } from "../../../../src/sim/ai/time.js";
import type { AiComponent } from "../../../../src/sim/ai/types.js";
import { createPlayerCombatState } from "../../../../src/sim/combat/state.js";
import {
  generateMarket,
  marketSeedForSystem,
} from "../../../../src/sim/economy/market.js";
import type { StepOptions } from "../../../../src/sim/flight/step.js";
import { add, identity, vec } from "../../../../src/sim/math.js";
import type { Vec3 } from "../../../../src/sim/math.js";
import type { DebrisContent } from "../../../../src/sim/world/debris.js";
import type { Entity } from "../../../../src/sim/world/entity.js";
import { PLAYER_ID } from "../../../../src/sim/world/ids.js";
import type { EntityId } from "../../../../src/sim/world/ids.js";
import { npcHoldCount } from "../../../../src/sim/world/npc-hold.js";
import { createWorld, spawnEntity } from "../../../../src/sim/world/world.js";
import {
  committedAiTrafficContent,
  galaxy0,
} from "../../../helpers/ai-world.js";
import { commoditiesFixture } from "../../../helpers/commodities.js";
import { debrisFixtureWithBoxes } from "../../../helpers/debris-fixture.js";
import {
  JETTISON,
  ejected,
  jettisonOptions,
  stepJettison,
} from "../../../helpers/jettison-scenario.js";
import type { JettisonScene } from "../../../helpers/jettison-scenario.js";
import { laveFixture } from "../../../helpers/lave.js";
import {
  FAR,
  playerInFlight,
  spawnPiece,
} from "../../../helpers/scoop-scenario.js";

describe("a trader that pays a pirate off", () => {
  it("should drop the demanded pods 0.75 s apart, and no more", () => {
    const { trader, scene } = robbedTrader(3);

    const run = runFor(scene, 6 * TICKS_PER_SECOND, trader.id);

    const [first = Number.NaN] = run.dumps;
    expect(run.dumps.map((tick) => tick - first)).toEqual([0, 90, 180]);
    expect(npcHoldCount(trader)).toBe(TRADER_PODS - 3);
    expect(cargoDemand(aiOf(trader), "cargodemandpaid")).toBe(1);
  });

  it("should be attacked until the pirate has counted them all, then let go", () => {
    const { trader, pirate, scene } = robbedTrader(3);
    const counted: number[] = [];

    for (let pods = 1; pods <= 3; pods += 1) {
      runUntil(scene, (dumped) => dumped.includes(trader.id));
      counted.push(cargoDemand(aiOf(pirate), "cargoDropped"));
      expect(attacks(pirate, trader.id), `pod ${String(pods)}`).toBe(true);
    }
    runFor(scene, RECONSIDER_TICKS, trader.id);

    expect(counted).toEqual([1, 2, 3]);
    expect(attacks(pirate, trader.id)).toBe(false);
  });
});

describe("a trader's pay-off in a world at the debris limit (E-354)", () => {
  it.each([
    { live: 243, left: 1 },
    { live: 244, left: 0 },
  ])(
    "should put $left of 2 demanded pods out of a trader with $live live entities",
    ({ live, left }) => {
      const { trader, pirate, scene } = robbedTrader(2);
      fillTo(scene, live);

      const { dumps } = runFor(scene, 3 * TICKS_PER_SECOND, trader.id);

      expect(cargoDemand(aiOf(trader), "cargodemandpaid")).toBe(1);
      expect(dumps).toHaveLength(left);
      expect(npcHoldCount(trader)).toBe(TRADER_PODS - left);
      expect(Math.max(0, cargoDemand(aiOf(pirate), "cargoDropped"))).toBe(left);
      expect(attacks(pirate, trader.id)).toBe(true);
    },
  );
});

describe("a player that pays a pirate off", () => {
  it("should be attacked one pod short of the demand, and let go at the demand", () => {
    const { pirate, scene } = robbedPlayer(RUNNING, 3);

    jettison(scene);
    jettison(scene);
    runFor(scene, RECONSIDER_TICKS, PLAYER_ID);
    const oneShort = attacks(pirate, PLAYER_ID);
    const counted = cargoDemand(aiOf(pirate), "cargoDropped");
    jettison(scene);
    runFor(scene, RECONSIDER_TICKS, PLAYER_ID);

    expect(counted).toBe(2);
    expect(oneShort).toBe(true);
    expect(attacks(pirate, PLAYER_ID)).toBe(false);
  });

  it("should be attacked on when it pays but does not run (isAggressive, :1030-1037)", () => {
    const { pirate, scene } = robbedPlayer(STANDING, 2);

    jettison(scene);
    jettison(scene);
    const counted = cargoDemand(aiOf(pirate), "cargoDropped");
    runFor(scene, RECONSIDER_TICKS, PLAYER_ID);

    expect(counted).toBe(2);
    expect(attacks(pirate, PLAYER_ID)).toBe(true);
  });

  it("should not pay a pirate out of its scanner range", () => {
    const { pirate, scene } = robbedPlayer(RUNNING, 1);
    const far = spawnPirate(scene, vec(40_000, 0, 0));
    for (let i = 0; i < THINK_TICKS; i += 1) stepJettison(scene);
    setCargoDemand(aiOf(far), "cargodemanded", 1);

    jettison(scene);

    expect(cargoDemand(aiOf(pirate), "cargoDropped")).toBe(1);
    expect(cargoDemand(aiOf(far), "cargoDropped")).toBe(-1);
  });
});

describe("a pirate that has counted no pod, fighting a fleeing trader", () => {
  // Only a pirate done with a robbery gets past the tree's combat entries to its
  // mission, where it robs the trader anew and asks for 2 pods at least
  // (`behaviourRobTarget`, :3594-3702).
  it.each([
    { demand: 0, outcome: "take it for no demand, and rob anew", anew: true },
    { demand: 1, outcome: "hold to it", anew: false },
  ])("should, at a demand of $demand, $outcome", ({ demand, anew }) => {
    const { trader, pirate, scene } = robbedTrader(demand);
    setCargoDemand(aiOf(trader), "cargodemand", -1);
    setCargoDemand(aiOf(pirate), "cargoDropped", 0);

    runFor(scene, RECONSIDER_TICKS, trader.id);

    expect(cargoDemand(aiOf(pirate), "cargodemanded") >= 2).toBe(anew);
    expect(attacks(pirate, trader.id)).toBe(true);
  });
});

// Helpers

const { system, config } = laveFixture();
const COMMODITIES = commoditiesFixture();

/** The debris content of Lave, with the hulls' compiled boxes. */
const CONTENT: DebrisContent = {
  ...debrisFixtureWithBoxes(),
  goods: COMMODITIES,
  market: generateMarket(
    system,
    COMMODITIES,
    marketSeedForSystem(system.id),
  ).goods.map((good) => ({ key: good.key, quantity: good.stock })),
};

/** `reconsider: 5` of the tree's attack entries, and the tick it acts on. */
const RECONSIDER_TICKS = 5 * TICKS_PER_SECOND + 1;

/** The pods in the trader's hold. */
const TRADER_PODS = 8;

/** Where the traders are robbed: out of the player's scan. */
const ROBBERY = vec(0, 0, -60_000);

/** In scan of each other, out of laser range for as long as a pay-off takes. */
const APART = vec(16_000, 0, 0);

/**
 * The app's step options with the debris content an NPC's hold reads and the AI
 * facts by which a pirate weighs the odds (an unknown hull counts as unarmed).
 */
function payOffOptions(): StepOptions {
  const options = jettisonOptions();
  const { ai } = committedAiTrafficContent();
  if (options.combat === undefined || ai === undefined) {
    throw new Error("the content is incomplete");
  }
  return {
    ...options,
    combat: { ...options.combat, debris: CONTENT },
    aiSystem: aiSystemFactsFor(system, {
      galaxy: galaxy0(),
      commodities: COMMODITIES,
      roleCategories: ai.roleCategories,
      shipKinds: ai.shipKinds,
    }),
  };
}

function emptyScene(speed = 0): JettisonScene {
  return {
    player: playerInFlight(speed),
    world: createWorld(24),
    combat: createPlayerCombatState(),
    options: payOffOptions(),
  };
}

interface ShipInit {
  readonly specKey: string;
  readonly tree: "pirate" | "trader";
  readonly offset: Vec3;
  readonly maxEnergy: number;
  readonly cargo: number;
}

/** A ship at rest, `offset` from the player's start. */
function spawnPriorityShip(scene: JettisonScene, init: ShipInit): Entity {
  const { tick } = scene.player;
  const result = spawnEntity(
    scene.world,
    {
      kind: "ship",
      specKey: init.specKey,
      scanClass: "CLASS_NEUTRAL",
      position: add(FAR, init.offset),
      orientation: identity(),
      radius: 40,
      maxEnergy: init.maxEnergy,
      cargo: init.cargo,
      role: init.tree,
      ai: createPriorityAi(init.tree, tick),
    },
    tick,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

/** A lone pirate that has thought once, so it watches for cargo. */
function spawnPirate(scene: JettisonScene, offset: Vec3): Entity {
  return spawnPriorityShip(scene, {
    specKey: "cobra3-pirate",
    tree: "pirate",
    offset,
    maxEnergy: 256,
    cargo: 0,
  });
}

/** `pirate` fights `victim` over `demand` pods, as `behaviourRobTarget` leaves it. */
function rob(pirate: Entity, victim: EntityId, demand: number): void {
  const ai = aiOf(pirate);
  addDefenseTarget(ai, victim, () => true);
  pirate.nav.targetId = victim;
  pirate.nav.behaviour = "ATTACK_TARGET";
  setCargoDemand(ai, "cargodemanded", demand);
  ai.wakeTick = 1;
}

/** A pirate has demanded `demand` pods of a losing trader in scan. */
function robbedTrader(demand: number): {
  readonly scene: JettisonScene;
  readonly trader: Entity;
  readonly pirate: Entity;
} {
  const scene = emptyScene();
  const trader = spawnPriorityShip(scene, {
    specKey: "cobra3-trader",
    tree: "trader",
    offset: ROBBERY,
    maxEnergy: 256,
    cargo: TRADER_PODS,
  });
  const pirate = spawnPirate(scene, add(ROBBERY, APART));
  for (let i = 0; i < THINK_TICKS; i += 1) stepJettison(scene);
  rob(pirate, trader.id, demand);
  const ai = aiOf(trader);
  // Below a quarter of its energy a ship is losing (`:1615-1619`).
  trader.energy = trader.maxEnergy / 5;
  addDefenseTarget(ai, pirate.id, () => true);
  setPrimaryAggressor(ai, pirate.id);
  setCargoDemand(ai, "cargodemand", demand);
  ai.wakeTick = 1;
  return { scene, trader, pirate };
}

/** Enough for every ship's first think. */
const THINK_TICKS = 60;

/** Faster than the three quarters of top speed a fleeing player flies at. */
const RUNNING = 0.9 * config.maxSpeed;

/** Too slow to count as fleeing (`PlayerEntity.m:3092`). */
const STANDING = 0.1 * config.maxSpeed;

/**
 * A pirate ahead and to the side has demanded `demand` pods of the player, who
 * flies on at `speed` with 8 t of food and has fired no shot.
 */
function robbedPlayer(
  speed: number,
  demand: number,
): { readonly scene: JettisonScene; readonly pirate: Entity } {
  const scene = emptyScene(speed);
  scene.combat.hold = Array.from({ length: 8 }, () => ({
    commodity: "food",
    amount: 1,
  }));
  const pirate = spawnPirate(scene, vec(16_000, 0, -6_000));
  for (let i = 0; i < THINK_TICKS; i += 1) stepJettison(scene);
  rob(pirate, PLAYER_ID, demand);
  return { scene, pirate };
}

/** The player throws one pod out, then waits the 0.75 s of an NPC's dump. */
function jettison(scene: JettisonScene): void {
  const pods = ejected(stepJettison(scene, JETTISON));
  if (pods.length !== 1) throw new Error("the player threw no pod out");
  for (let i = 0; i < 90; i += 1) stepJettison(scene);
}

/** Add pods far from everyone until the world holds `count` live entities. */
function fillTo({ world }: JettisonScene, count: number): void {
  while (world.store.live.length < count) {
    spawnPiece(world, vec(100_000 + 1_000 * world.store.live.length, 0, 0));
  }
}

/** Step `ticks`; the ticks on which `dumper` threw a pod out. */
function runFor(
  scene: JettisonScene,
  ticks: number,
  dumper: EntityId,
): { readonly dumps: readonly number[] } {
  const dumps: number[] = [];
  for (let i = 0; i < ticks; i += 1) {
    for (const { owner } of ejected(stepJettison(scene))) {
      if (owner === dumper) dumps.push(scene.player.tick);
    }
  }
  return { dumps };
}

/** Step until `done` accepts the owners of a tick's pods, 10 s at most. */
function runUntil(
  scene: JettisonScene,
  done: (owners: readonly EntityId[]) => boolean,
): void {
  for (let i = 0; i < 10 * TICKS_PER_SECOND; i += 1) {
    if (done(ejected(stepJettison(scene)).map(({ owner }) => owner))) return;
  }
  throw new Error("nothing was dumped within 10 s");
}

/** Whether `ship` flies an attack at `target`. */
function attacks(ship: Entity, target: EntityId): boolean {
  return (
    ship.nav.targetId === target && ship.nav.behaviour.startsWith("ATTACK_")
  );
}

function aiOf(entity: Entity): AiComponent {
  if (entity.ai === null) throw new Error("the ship has no AI");
  return entity.ai;
}
