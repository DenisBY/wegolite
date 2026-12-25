// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The priority AI's kill notification in the world (Phase 23 D-17).
 *
 * Ships run a priority module built with `makePriorityAi` over
 * `PRIORITY_TABLES`' handler sets and responses, plus a test tree whose start
 * applies one handler set: one composed from `responsesAddStandard` alone
 * ("standard") or the docking set (standard plus `responsesAddDocking`,
 * `behaviourDockWithStation`, `oolite-priorityai.js:2957-3012`; round-4
 * R4-M2). The response table wraps `standard_shipKilledOther` to count its
 * runs. `stepWorld` runs the start; `resolveShots` applies the tick's damage
 * records, kills in ascending victim id and drains once, both with the test
 * registry.
 *
 * The damage enters as the ledger records the beam and the collision stage
 * queue (`"laser"` and `"scrape"` `HitRecord`s, the ram's damage being the
 * collision stage's scrape record, `src/sim/combat/collide.ts`), through
 * `resolveShots`' record input; the hit geometry has its own tests.
 *
 * - A same-tick mutual kill, one victim by laser and the other by ram, in
 *   both id orders: no `shipKilledOther` handler runs, because both killers
 *   are dead at the drain and a dead entity gets no event (`deliverAiEvent`).
 * - A killer that survives gets the handler once per kill, on either set.
 * - The kills of a tick are all resolved before any delivery: a handler sees
 *   the other victims of the tick already gone.
 */

import { describe, expect, it } from "vitest";

import { PRIORITY_TABLES } from "../../../src/sim/ai/priority.js";
import { createPriorityAi } from "../../../src/sim/ai/priority.js";
import { makePriorityAi } from "../../../src/sim/ai/priority/engine.js";
import { applyHandlers } from "../../../src/sim/ai/priority/handlers.js";
import type {
  PriorityResponse,
  ResponseTable,
} from "../../../src/sim/ai/priority/handlers.js";
import type { AiContext } from "../../../src/sim/ai/types.js";
import type { HitRecord } from "../../../src/sim/combat/ledger.js";
import { resolveShots } from "../../../src/sim/combat/step.js";
import type { SimEvent } from "../../../src/sim/events.js";
import { ZERO_INTENT } from "../../../src/sim/flight/controller.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import { stepFlight } from "../../../src/sim/flight/step.js";
import { identity, vec } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import { DT } from "../../../src/sim/time.js";
import type { EntityId } from "../../../src/sim/world/ids.js";
import { stepWorld } from "../../../src/sim/world/step.js";
import type { AiRegistry } from "../../../src/sim/world/step.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { laveFixture } from "../../helpers/lave.js";

const { layout, config } = laveFixture();

/** The test trees, each selecting one handler set at its start. */
const SET_OF_TREE = {
  "kill-standard": "standard",
  "kill-docking": "docking",
} as const;
type KillTree = keyof typeof SET_OF_TREE;

describe("a same-tick mutual kill (D-17)", () => {
  it.each([
    ["the lower id lasers the higher, which rams it back", "low"],
    ["the higher id lasers the lower, which rams it back", "high"],
  ] as const)(
    "should run no shipKilledOther handler when %s",
    (_name, shooter) => {
      // Arrange
      const scene = sceneOf(["kill-standard", "kill-docking"]);
      const [low, high] = scene.ships;
      if (low === undefined || high === undefined) throw new Error("no ships");
      const laserer = shooter === "low" ? low : high;
      const rammer = shooter === "low" ? high : low;

      // Act: the laser kills the rammer, the ram kills the laserer.
      const events = killTick(scene, [
        record("laser", laserer, rammer),
        record("scrape", rammer, laserer),
      ]);

      // Assert: each is credited to the other (D11), and neither is told.
      expect(creditsOf(events)).toEqual([
        [low, high],
        [high, low],
      ]);
      expect(scene.heard).toEqual([]);
    },
  );
});

describe("a killer that survives (D-17)", () => {
  it.each([["kill-standard"], ["kill-docking"]] as const)(
    "should run its shipKilledOther handler once, on the %s set",
    (tree) => {
      // Arrange
      const scene = sceneOf([tree, null]);
      const [killer, victim] = scene.ships;
      if (killer === undefined || victim === undefined) {
        throw new Error("no ships");
      }

      // Act
      killTick(scene, [record("laser", killer, victim)]);

      // Assert
      expect(scene.heard).toEqual([
        `${String(killer)} heard ${String(victim)}`,
      ]);
    },
  );

  it("should run it once per kill, for a ram and a laser kill in one tick", () => {
    // Arrange
    const scene = sceneOf(["kill-standard", null, null]);
    const [killer, first, second] = scene.ships;
    if (killer === undefined || first === undefined || second === undefined) {
      throw new Error("no ships");
    }

    // Act
    killTick(scene, [
      record("laser", killer, first),
      record("scrape", killer, second),
    ]);

    // Assert
    expect(scene.heard).toEqual([
      `${String(killer)} heard ${String(first)}`,
      `${String(killer)} heard ${String(second)}`,
    ]);
  });

  it("should see every victim of the tick already gone: no drain runs between two kill sites", () => {
    // Arrange: #a kills #b, #c kills #d, in ascending victim order.
    const scene = sceneOf(["kill-standard", null, "kill-docking", null]);
    const [a, b, c, d] = scene.ships;
    if (
      a === undefined ||
      b === undefined ||
      c === undefined ||
      d === undefined
    ) {
      throw new Error("no ships");
    }

    // Act
    killTick(scene, [record("laser", a, b), record("scrape", c, d)]);

    // Assert
    expect(scene.heard).toEqual([
      `${String(a)} heard ${String(b)}`,
      `${String(c)} heard ${String(d)}`,
    ]);
    expect(scene.seenAlive).toEqual([]);
  });
});

// Helpers

interface Scene {
  readonly world: World;
  readonly player: FlightState;
  readonly registry: AiRegistry;
  /** The ships in spawn (ascending id) order. */
  readonly ships: readonly EntityId[];
  /** One line per `standard_shipKilledOther` run: "<ship> heard <victim>". */
  readonly heard: string[];
  /** Victims of the tick a handler still saw alive. */
  readonly seenAlive: EntityId[];
}

/** A player launched and flying, parked far from the station and the planet. */
function flyingPlayer(): FlightState {
  const player = initFlightState(layout);
  stepFlight(player, layout, config, ZERO_INTENT, [{ kind: "launch" }], DT);
  stepFlight(player, layout, config, ZERO_INTENT, [{ kind: "skipLaunch" }], DT);
  player.position = vec(1e7, 0, 0);
  player.orientation = identity();
  player.speed = 0;
  return player;
}

/**
 * A world of ships 1 km apart, each with a priority AI of the given test tree
 * (null: no AI), started by one `stepWorld` with the test registry.
 */
function sceneOf(trees: readonly (KillTree | null)[]): Scene {
  const world = createWorld(7);
  const player = flyingPlayer();
  const heard: string[] = [];
  const seenAlive: EntityId[] = [];
  const ships = trees.map((tree, i) =>
    spawnShip(world, vec(1e7, 1000 * (i + 1), 0), tree, player.tick),
  );
  const killed: ResponseTable = PRIORITY_TABLES.responses;
  const real: PriorityResponse | undefined = killed.standard_shipKilledOther;
  const counting: PriorityResponse = (ctx: AiContext, args) => {
    heard.push(`${String(ctx.self)} heard ${String(args[0])}`);
    for (const ship of ships) {
      if (ship !== ctx.self && trees[ships.indexOf(ship)] === null) {
        if (ctx.view.isValid(ship)) seenAlive.push(ship);
      }
    }
    real?.(ctx, args);
  };
  const module = makePriorityAi({
    trees: {
      "kill-standard": [{ behaviour: () => undefined }],
      "kill-docking": [{ behaviour: () => undefined }],
    },
    treeStarts: {
      "kill-standard": (ctx) => {
        applyHandlers(ctx, SET_OF_TREE["kill-standard"]);
      },
      "kill-docking": (ctx) => {
        applyHandlers(ctx, SET_OF_TREE["kill-docking"]);
      },
    },
    handlerSets: PRIORITY_TABLES.handlerSets,
    responses: { ...killed, standard_shipKilledOther: counting },
  });
  const registry: AiRegistry = { priority: module };
  stepWorld(world, player, layout, DT, registry);
  for (const [i, ship] of ships.entries()) {
    const hs = world.store.get(ship)?.ai?.params["hs"];
    const tree = trees[i];
    expect(hs ?? null).toBe(
      tree === null || tree === undefined ? null : SET_OF_TREE[tree],
    );
  }
  return { world, player, registry, ships, heard, seenAlive };
}

function spawnShip(
  world: World,
  position: Vec3,
  tree: KillTree | null,
  tick: number,
): EntityId {
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey: "adder",
      scanClass: "CLASS_NEUTRAL",
      position,
      orientation: identity(),
      radius: 30,
      maxEnergy: 85,
      ...(tree === null ? {} : { ai: createPriorityAi(tree, tick) }),
    },
    tick,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity.id;
}

/** A lethal damage record of `kind` from `source` on `target`. */
function record(
  kind: Exclude<HitRecord["kind"], "blast">,
  source: EntityId,
  target: EntityId,
): HitRecord {
  return { kind, source, target, amount: 1000, sourcePosition: vec(0, 0, 0) };
}

/** One `resolveShots` tick with the records as its damage, with the test registry. */
function killTick(scene: Scene, records: readonly HitRecord[]): SimEvent[] {
  return resolveShots(
    scene.world,
    true,
    scene.player,
    undefined,
    [],
    undefined,
    DT,
    layout,
    scene.registry,
    undefined,
    records,
  );
}

/** Each destroyed ship with the killer it is credited to, in event order. */
function creditsOf(events: readonly SimEvent[]): [EntityId, EntityId][] {
  return events.flatMap((event): [EntityId, EntityId][] =>
    event.kind === "shipDestroyed" ? [[event.id, event.killer]] : [],
  );
}
