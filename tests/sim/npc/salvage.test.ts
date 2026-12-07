// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Pirates go after loose cargo (AI-12, plan 24-15): the salvage predicates, the
 * salvage node of the pirate tree and what a ship does when it has scooped
 * something (`oolite-priorityai.js:2339-2376, 2882-2889, 5602-5610`, pin
 * 7437f22). The whole-game cases run the real pirate tree through `stepSim`.
 */

import { afterEach, describe, expect, it, vi } from "vitest";

import { createPriorityAi } from "../../../src/sim/ai/priority.js";
import { communicate } from "../../../src/sim/ai/priority/comms.js";
import {
  conditionScannerContainsSalvageForGroup,
  conditionScannerContainsSalvageForMe,
} from "../../../src/sim/ai/priority/conditions-pirate.js";
import {
  cargoDemand,
  ltcacheEntry,
  setCargoDemand,
  writeSlot,
} from "../../../src/sim/ai/priority/state.js";
import { TICKS_PER_SECOND } from "../../../src/sim/ai/time.js";
import type { AiComponent, AiContext } from "../../../src/sim/ai/types.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import { add, identity, vec } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import { npcStepFactsFor } from "../../../src/sim/sim.js";
import { createShipControl } from "../../../src/sim/world/control-impl.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import { createWorldView } from "../../../src/sim/world/view-impl.js";
import {
  createWorld,
  postAiEvent,
  spawnEntity,
} from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { laveFixture } from "../../helpers/lave.js";
import {
  FAR,
  npcScoopOptions,
  playerInFlight,
  spawnPiece,
  stepScene,
} from "../../helpers/scoop-scenario.js";
import type { PieceInit } from "../../helpers/scoop-scenario.js";
import { startedComponent } from "../ai/priority/replay.js";

// Watched, not replaced: no comms role holds the salvage message, so nothing
// of it reaches the world.
vi.mock("../../../src/sim/ai/priority/comms.js", { spy: true });

afterEach(() => {
  vi.clearAllMocks();
});

/** `max_flight_speed` of the Cobra III pirate (`shipdata.plist`). */
const PIRATE_MAX_SPEED = 300;

describe.each([
  {
    name: "conditionScannerContainsSalvageForGroup",
    condition: conditionScannerContainsSalvageForGroup,
  },
  {
    name: "conditionScannerContainsSalvageForMe",
    condition: conditionScannerContainsSalvageForMe,
  },
])("$name", ({ condition }) => {
  it.each<{ readonly name: string; readonly piece: PieceInit }>([
    { name: "a drifting pod", piece: { velocity: vec(3, 4, 0) } },
    {
      name: "an alloy plate",
      piece: { model: "plate", commodity: "alloys", velocity: vec(0, 0, 9) },
    },
    {
      name: "a pod just slower than the pirate can fly",
      piece: { velocity: vec(PIRATE_MAX_SPEED - 1, 0, 0) },
    },
  ])("should find $name", ({ piece }) => {
    const { ctx } = scanning("cobra3-pirate", piece);

    expect(condition(ctx)).toBe(true);
  });

  it.each<{ readonly name: string; readonly piece: PieceInit }>([
    { name: "an empty pod", piece: { commodity: "", amount: 0 } },
    {
      name: "a pod as fast as the pirate can fly",
      piece: { velocity: vec(PIRATE_MAX_SPEED, 0, 0) },
    },
    {
      name: "a faster pod",
      piece: { velocity: vec(0, PIRATE_MAX_SPEED + 50, 0) },
    },
  ])(
    "should not find $name, after one draw for the scan's offset (:705)",
    ({ piece }) => {
      const { ctx, draws } = scanning("cobra3-pirate", piece);

      expect(condition(ctx)).toBe(false);
      expect(draws).toHaveLength(1);
    },
  );
});

describe("the salvage predicates of one ship", () => {
  it("should remember the scooping pirate's top speed for the group (:2357)", () => {
    const { ctx } = scanning("cobra3-pirate", {});

    conditionScannerContainsSalvageForGroup(ctx);

    expect(
      ltcacheEntry(ctx.ai, "conditionScannerContainsSalvageForGroup"),
    ).toBe(PIRATE_MAX_SPEED);
  });

  it("should leave a pod alone, without a draw, on a ship with no scoop (:2369-2372)", () => {
    const { ctx, draws } = scanning("shuttle", {});

    expect(conditionScannerContainsSalvageForMe(ctx)).toBe(false);
    expect(draws).toEqual([]);
  });
});

describe("a pirate with a scoop", () => {
  it.each<{
    readonly name: string;
    readonly piece: PieceInit;
    readonly stowed: { readonly commodity: string; readonly amount: number };
  }>([
    {
      name: "a drifting pod",
      piece: { commodity: "gold", amount: 7, velocity: vec(6, 0, 8) },
      stowed: { commodity: "gold", amount: 7 },
    },
    {
      name: "an alloy plate",
      piece: { model: "plate", commodity: "alloys", velocity: vec(0, 5, 0) },
      stowed: { commodity: "alloys", amount: 1 },
    },
  ])(
    "should fly to $name and scoop it into the front of its hold",
    ({ piece, stowed }) => {
      const scene = pirateScene();
      scene.pirate.holdScooped = [{ commodity: "textiles", amount: 1 }];
      const pod = scene.piece(vec(600, 150, -2_500), piece);

      scene.stepUntilCollecting(pod);
      scene.stepUntilGone(pod);

      expect(scene.pirate.holdScooped).toEqual([
        stowed,
        { commodity: "textiles", amount: 1 },
      ]);
    },
  );
});

describe("a pirate that hears it has scooped something (:5602-5610)", () => {
  it("should announce the cargo and forget how many pods were dropped", () => {
    const scene = pirateScene();
    const pod = scene.piece(vec(0, 0, -2_500), { commodity: "gold" });
    scene.stepUntilCollecting(pod);
    setCargoDemand(aiOf(scene.pirate), "cargoDropped", 2);

    scene.stepUntilGone(pod);
    scene.step();

    expect(announcements()).toEqual([
      ["oolite_scoopedCargo", { oolite_goodsDescription: "gold" }, 4],
    ]);
    expect(cargoDemand(aiOf(scene.pirate), "cargoDropped")).toBe(-1);
  });

  it("should say nothing about an empty pod, and still forget the count", () => {
    const scene = pirateScene();
    const pod = scene.piece(vec(0, 0, -2_500), {});
    scene.stepUntilCollecting(pod);
    setCargoDemand(aiOf(scene.pirate), "cargoDropped", 2);

    postAiEvent(scene.world, {
      to: scene.pirate.id,
      name: "shipScoopedOther",
      a: pod.id,
    });
    scene.step();

    expect(announcements()).toEqual([]);
    expect(cargoDemand(aiOf(scene.pirate), "cargoDropped")).toBe(-1);
  });
});

// Helpers

const { layout } = laveFixture();

/** Out of the player's scan. */
const PLACE = vec(0, 0, -60_000);

function spawnShip(world: World, specKey: string, ai?: AiComponent): Entity {
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey,
      scanClass: "CLASS_NEUTRAL",
      position: add(FAR, PLACE),
      orientation: identity(),
      radius: 40,
      maxEnergy: 256,
      role: "pirate",
      ...(ai === undefined ? {} : { ai }),
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

/** The context of a ship of `specKey` whose last scan found one `piece`. */
function scanning(
  specKey: string,
  piece: PieceInit,
): { readonly ctx: AiContext; readonly draws: readonly number[] } {
  const world = createWorld(24);
  const player = playerInFlight();
  const ship = spawnShip(world, specKey);
  const pod = spawnPiece(world, add(PLACE, vec(1_000, 0, 0)), piece);
  const facts = npcStepFactsFor(npcScoopOptions(), createPlayerCombatState());
  const view = createWorldView(world, player, layout, 0, undefined, facts);
  const ai = startedComponent("pirate", view.tick);
  writeSlot(ai.params, "scan", [pod.id]);
  const draws: number[] = [];
  return {
    draws,
    ctx: {
      self: ship.id,
      view,
      ctl: createShipControl(world, ship.id, view.tick),
      ai,
      random: () => {
        draws.push(0.5);
        return 0.5;
      },
    },
  };
}

interface PirateScene {
  readonly world: World;
  readonly pirate: Entity;
  /** A pod or plate `offset` from the pirate's start (-z is ahead). */
  readonly piece: (offset: Vec3, init: PieceInit) => Entity;
  readonly step: () => void;
  /** Step until the pirate collects `pod`, 10 s at most. */
  readonly stepUntilCollecting: (pod: Entity) => void;
  /** Step until `pod` has left the world, 2 minutes at most. */
  readonly stepUntilGone: (pod: Entity) => void;
}

/** A lone pirate with the real pirate tree, far from everything. */
function pirateScene(): PirateScene {
  const world = createWorld(24);
  const player = playerInFlight();
  const combat = createPlayerCombatState();
  const options = npcScoopOptions();
  const pirate = spawnShip(
    world,
    "cobra3-pirate",
    createPriorityAi("pirate", player.tick),
  );
  const step = (): void => {
    stepScene(player, world, combat, options);
  };
  const stepUntil = (done: () => boolean, seconds: number): void => {
    for (let tick = 0; tick < seconds * TICKS_PER_SECOND; tick += 1) {
      step();
      if (done()) return;
    }
    throw new Error(`not within ${String(seconds)} s`);
  };
  return {
    world,
    pirate,
    step,
    piece: (offset, init) => spawnPiece(world, add(PLACE, offset), init),
    stepUntilCollecting: (pod) => {
      stepUntil(
        () =>
          pirate.nav.behaviour === "COLLECT_TARGET" &&
          pirate.nav.targetId === pod.id,
        10,
      );
    },
    stepUntilGone: (pod) => {
      stepUntil(() => pod.dead, 120);
    },
  };
}

function aiOf(ship: Entity): AiComponent {
  if (ship.ai === null) throw new Error("the ship has no AI");
  return ship.ai;
}

/** The arguments of every scooped-cargo message, without the context. */
function announcements(): unknown[] {
  return vi
    .mocked(communicate)
    .mock.calls.filter(([, key]) => key === "oolite_scoopedCargo")
    .map(([, ...rest]) => rest);
}
