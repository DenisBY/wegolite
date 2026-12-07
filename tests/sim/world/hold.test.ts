// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The trader's hold as the priority AI reads it (Phase 23 D-15, plan 23-14):
 * `WorldView.holdComposition` reads the one hold list (`currentHold`, Phase 24
 * D-08), which for a hold as it spawned is one
 * `drawPodContents` call with count = `cargo` on the first-generation market,
 * from the stateless "hold" fork. The tests pin the decision's promises: the
 * draw takes nothing from the "ai" or "combat" streams (T-23-28), the same
 * world gives the same hold on every read, the pods a kill releases are the
 * same whether or not the hold was read, and the hold is aggregated per
 * commodity in the goods' order (`cargoListForScripting`,
 * `ShipEntity.m:7235-7267`).
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import type { Commodity } from "../../../src/content/types.js";
import {
  generateMarket,
  marketSeedForSystem,
} from "../../../src/sim/economy/market.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import { identity, vec } from "../../../src/sim/math.js";
import type { NpcStepFacts } from "../../../src/sim/npc/stats.js";
import { createRngState, forkSeed } from "../../../src/sim/rng.js";
import {
  drawPodContents,
  resolvePodCargoKind,
} from "../../../src/sim/world/debris.js";
import type {
  DebrisContent,
  PodMarketEntry,
} from "../../../src/sim/world/debris.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import { PLAYER_ID } from "../../../src/sim/world/ids.js";
import { killShip } from "../../../src/sim/world/kill.js";
import { serializeEntity } from "../../../src/sim/world/serialize.js";
import { createWorldView } from "../../../src/sim/world/view-impl.js";
import type { WorldView } from "../../../src/sim/world/view.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { rowSystemFacts } from "../../helpers/ai-facts.js";
import { commoditiesFixture } from "../../helpers/commodities.js";
import { debrisFixture } from "../../helpers/debris-fixture.js";
import { laveFixture } from "../../helpers/lave.js";

const COMMODITIES = commoditiesFixture();
const { layout, system } = laveFixture();

/** Lave's first-generation market as the content carries it. */
const LAVE_MARKET: readonly PodMarketEntry[] = generateMarket(
  system,
  COMMODITIES,
  marketSeedForSystem(system.id),
).goods.map((good) => ({ key: good.key, quantity: good.stock }));

function facts(
  goods: readonly Commodity[] = COMMODITIES,
  market: readonly PodMarketEntry[] = LAVE_MARKET,
): NpcStepFacts {
  return { system: { ...rowSystemFacts(), goods, market } };
}

function viewOf(world: World, stepFacts: NpcStepFacts = facts()): WorldView {
  const player = initFlightState(layout);
  player.mode = "inFlight";
  return createWorldView(world, player, layout, 0, undefined, stepFacts);
}

function spawnTrader(
  world: World,
  cargo: number,
  role = "trader",
  x = 100,
): Entity {
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey: "adder",
      scanClass: "CLASS_NEUTRAL",
      position: vec(x, 200, 300),
      orientation: identity(),
      radius: 30,
      maxEnergy: 85,
      cargo,
      role,
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

function content(): DebrisContent {
  return { ...debrisFixture(), goods: COMMODITIES, market: LAVE_MARKET };
}

/** A hand-built tonne commodity of `key` (only the drawn fields matter). */
function tonnes(key: string): Commodity {
  const base = COMMODITIES.find((good) => good.unit === "t");
  if (base === undefined) throw new Error("no tonne commodity in the fixture");
  return { ...base, key, legalityExport: 0 };
}

describe("holdComposition takes nothing from the stored streams (D-15, T-23-28)", () => {
  it("should leave every entity's ai and combat stream as it was, after any number of reads", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 0xffff }),
        fc.array(fc.integer({ min: 0, max: 40 }), {
          minLength: 1,
          maxLength: 4,
        }),
        fc.integer({ min: 1, max: 5 }),
        (seed, holds, reads) => {
          // Arrange
          const world = createWorld(seed);
          const ships = holds.map((cargo, i) =>
            spawnTrader(world, cargo, "trader", 100 + i * 1000),
          );
          const before = ships.map((s) => ({ ...s.rng }));
          const view = viewOf(world);

          // Act
          let drawn = 0;
          for (let r = 0; r < reads; r += 1) {
            for (const ship of ships) {
              drawn += view.holdComposition(ship.id).length;
            }
          }

          // Assert
          expect(ships.map((s) => ({ ...s.rng }))).toEqual(before);
          // A read of a ship with cargo draws a hold (the check is not vacuous).
          if (holds.some((cargo) => cargo > 0)) {
            expect(drawn).toBeGreaterThan(0);
          }
        },
      ),
      { numRuns: 60 },
    );
  });

  it("should give the same hold on every read of the same world", () => {
    // Arrange
    const world = createWorld(7);
    const trader = spawnTrader(world, 25);

    // Act
    const first = viewOf(world).holdComposition(trader.id);
    const second = viewOf(world).holdComposition(trader.id);

    // Assert
    expect(first.length).toBeGreaterThan(0);
    expect(second).toEqual(first);
  });

  it("should leave the pods a kill releases unchanged by earlier hold reads", () => {
    for (let seed = 1; seed <= 12; seed += 1) {
      // Arrange: two identical worlds, the hold read three times in one.
      const read = createWorld(seed);
      const unread = createWorld(seed);
      const a = spawnTrader(read, 12);
      const b = spawnTrader(unread, 12);
      const view = viewOf(read);
      for (let r = 0; r < 3; r += 1) view.holdComposition(a.id);

      // Act
      killShip(read, a.id, PLAYER_ID, [], { tick: 5, content: content() });
      killShip(unread, b.id, PLAYER_ID, [], { tick: 5, content: content() });

      // Assert: every released entity (pods with their contents) the same.
      expect(read.store.live.map(serializeEntity)).toEqual(
        unread.store.live.map(serializeEntity),
      );
      expect(read.store.live.some((e) => e.kind === "cargo")).toBe(true);
    }
  });
});

describe("holdComposition draws the hold by D-15's rule", () => {
  it("should be one drawPodContents call of count cargo from the hold fork, summed per commodity in the goods' order", () => {
    for (let seed = 1; seed <= 16; seed += 1) {
      // Arrange
      const world = createWorld(seed);
      const trader = spawnTrader(world, 30);
      const pods = drawPodContents(
        resolvePodCargoKind(trader),
        createRngState(forkSeed(world.worldSeed, trader.id, "hold")),
        COMMODITIES,
        LAVE_MARKET,
        30,
      );
      const order = COMMODITIES.map((good) => good.key);

      // Act
      const hold = viewOf(world).holdComposition(trader.id);

      // Assert: the pods' sums per commodity, listed once each in goods order.
      for (const { commodity, quantity } of hold) {
        const sum = pods
          .filter((pod) => pod.commodity === commodity)
          .reduce((total, pod) => total + pod.amount, 0);
        expect(quantity).toBe(sum);
      }
      expect(hold.map((c) => c.commodity).sort()).toEqual(
        [...new Set(pods.map((pod) => pod.commodity))].sort(),
      );
      const positions = hold.map((c) => order.indexOf(c.commodity));
      expect(positions).toEqual([...positions].sort((x, y) => x - y));
    }
  });

  it("should not draw the hold from the pod fork", () => {
    // Arrange: a market where every pod picks among several goods.
    let differing = 0;
    for (let seed = 1; seed <= 16; seed += 1) {
      const world = createWorld(seed);
      const trader = spawnTrader(world, 30);
      const fromPodFork = drawPodContents(
        resolvePodCargoKind(trader),
        createRngState(forkSeed(world.worldSeed, trader.id, "pod")),
        COMMODITIES,
        LAVE_MARKET,
        30,
      );
      const podSums = new Map<string, number>();
      for (const pod of fromPodFork) {
        podSums.set(
          pod.commodity,
          (podSums.get(pod.commodity) ?? 0) + pod.amount,
        );
      }

      // Act
      const hold = viewOf(world).holdComposition(trader.id);

      // Assert (counted): the two forks give different holds.
      const same =
        hold.length === podSums.size &&
        hold.every((c) => podSums.get(c.commodity) === c.quantity);
      if (!same) differing += 1;
    }
    expect(differing).toBeGreaterThan(8);
  });

  it("should hold every pod of a tonne-only market, each commodity once", () => {
    // Arrange: three tonne goods, all in stock.
    const goods = [tonnes("alpha"), tonnes("beta"), tonnes("gamma")];
    const market = goods.map((good) => ({ key: good.key, quantity: 20 }));
    const world = createWorld(3);
    const trader = spawnTrader(world, 17);

    // Act
    const hold = viewOf(world, facts(goods, market)).holdComposition(trader.id);

    // Assert: 17 one-tonne pods in all, each good listed at most once.
    expect(hold.reduce((total, c) => total + c.quantity, 0)).toBe(17);
    expect(new Set(hold.map((c) => c.commodity)).size).toBe(hold.length);
  });

  it("should list a one-good market as that good holding the whole cargo", () => {
    // Arrange
    const goods = [tonnes("only")];
    const world = createWorld(5);
    const trader = spawnTrader(world, 9);

    // Act
    const hold = viewOf(
      world,
      facts(goods, [{ key: "only", quantity: 3 }]),
    ).holdComposition(trader.id);

    // Assert
    expect(hold).toEqual([{ commodity: "only", quantity: 9 }]);
  });

  it("should read an empty hold for cargo 0, a missing id and a view without facts", () => {
    // Arrange
    const world = createWorld(9);
    const empty = spawnTrader(world, 0);
    const laden = spawnTrader(world, 10, "trader", 5000);

    // Act / Assert
    expect(viewOf(world).holdComposition(empty.id)).toEqual([]);
    expect(viewOf(world).holdComposition(9_999)).toEqual([]);
    expect(viewOf(world, {}).holdComposition(laden.id)).toEqual([]);
    expect(viewOf(world).holdComposition(laden.id)).not.toEqual([]);
  });
});

describe("marketCommodity", () => {
  it("should report a good's price_economic and peaks, and nothing for an unknown good or without facts", () => {
    // Arrange
    const world = createWorld(1);
    const food = COMMODITIES.find((good) => good.key === "food");
    if (food === undefined) throw new Error("no food in the fixture");

    // Act / Assert
    expect(viewOf(world).marketCommodity("food")).toEqual({
      priceEconomic: food.priceEconomic,
      peakExport: food.peakExport,
      peakImport: food.peakImport,
    });
    expect(viewOf(world).marketCommodity("no-such-good")).toBeUndefined();
    expect(viewOf(world, {}).marketCommodity("food")).toBeUndefined();
  });
});
