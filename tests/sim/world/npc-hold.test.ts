// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * An NPC's hold is one ordered list (Phase 24 D-08, plan 24-06): the priority
 * AI's view, the cargo space and the pods a kill releases read the same pods,
 * as Oolite keeps one `cargo` array per ship.
 *
 * Which pods survive a kill is recomputed here from the C lines
 * (`releaseCargoPodsDebris`, `ShipEntity.m:7814-7879`: `Ranrot() % 100 <
 * cargo_chance`, 70 falling by 30 to the floor of 10, at most 15 pods, each
 * survivor `[jetsam objectAtIndex:i]`), never by calling the release.
 */

import { describe, expect, it } from "vitest";

import type { Commodity } from "../../../src/content/types.js";
import {
  generateMarket,
  marketSeedForSystem,
} from "../../../src/sim/economy/market.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import { identity, vec } from "../../../src/sim/math.js";
import type { AiSystemFacts } from "../../../src/sim/npc/stats.js";
import { createRngState, rngNext } from "../../../src/sim/rng.js";
import type {
  DebrisContent,
  PodMarketEntry,
} from "../../../src/sim/world/debris.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import { PLAYER_ID } from "../../../src/sim/world/ids.js";
import { killShip } from "../../../src/sim/world/kill.js";
import { currentHold, npcHoldCount } from "../../../src/sim/world/npc-hold.js";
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

/** The kill's content and the AI view's facts of the same system. */
const CONTENT: DebrisContent = {
  ...debrisFixture(),
  goods: COMMODITIES,
  market: LAVE_MARKET,
};
const FACTS: AiSystemFacts = {
  ...rowSystemFacts(),
  goods: COMMODITIES,
  market: LAVE_MARKET,
};

describe("a kill releases the pods the hold held", () => {
  it("should release, at each surviving index, the pod the AI's view counted there", () => {
    let released = 0;
    for (let seed = 1; seed <= 24; seed += 1) {
      // Arrange
      const world = createWorld(seed);
      const trader = spawnTrader(world, 12);
      const seen = currentHold(world, trader, FACTS);
      const listed = viewOf(world).holdComposition(trader.id);
      const survivors = survivingIndices(trader.rng.combat, 12);

      // Act
      kill(world, trader, CONTENT);

      // Assert: pod for pod, and the view listed the sums of those same pods.
      expect(podsOf(world).map(contentsOf)).toEqual(
        survivors.map((index) => seen[index]),
      );
      expect(sumsOf(listed)).toEqual(sumsOfPods(seen));
      released += survivors.length;
    }
    expect(released).toBeGreaterThan(40);
  });

  it("should release hold[3], not hold[0], when only the pod at index 3 survives", () => {
    // Arrange: a hold whose pod 3 differs from pod 0, and a death stream whose
    // five survival rolls let only index 3 through.
    const world = createWorld(worldSeedWithDistinctPods());
    const trader = spawnTrader(world, 5);
    trader.rng.combat = streamWithSurvivors(5, [3]);
    const hold = currentHold(world, trader, CONTENT);

    // Act
    kill(world, trader, CONTENT);

    // Assert
    expect(hold[3]).not.toEqual(hold[0]);
    expect(podsOf(world).map(contentsOf)).toEqual([hold[3]]);
  });

  it("should release 1 t of Alloys in every plate, with or without goods in the content", () => {
    for (const content of [CONTENT, debrisFixture()]) {
      let plates = 0;
      for (let seed = 1; seed <= 40; seed += 1) {
        // Arrange
        const world = createWorld(seed);
        const trader = spawnTrader(world, 0);

        // Act
        kill(world, trader, content);

        // Assert (ShipEntity.m:8105)
        for (const plate of world.store.live) {
          if (plate.specKey !== "alloy") continue;
          expect(contentsOf(plate)).toEqual({ commodity: "alloys", amount: 1 });
          plates += 1;
        }
      }
      expect(plates).toBeGreaterThan(0);
    }
  });
});

describe("a hold whose contents the content cannot name", () => {
  it.each<[string, DebrisContent]>([
    ["no goods", { ...debrisFixture(), market: LAVE_MARKET }],
    ["no market", { ...debrisFixture(), goods: COMMODITIES }],
    ["no usable good", { ...CONTENT, goods: [unusableGood()] }],
  ])(
    "should take the same draws and release the same number of pods, anonymous, with %s",
    (_what, bare) => {
      let released = 0;
      for (let seed = 1; seed <= 12; seed += 1) {
        // Arrange: the same ship in two worlds, only the content differs.
        const named = createWorld(seed);
        const anonymous = createWorld(seed);
        const a = spawnTrader(named, 9);
        const b = spawnTrader(anonymous, 9);
        const survivors = survivingIndices(b.rng.combat, 9);

        // Act
        kill(named, a, CONTENT);
        kill(anonymous, b, bare);

        // Assert: one anonymous pod per survivor, at the same place, and the
        // death stream (the wrecks and plates after the pods) unmoved.
        const pods = podsOf(anonymous);
        expect(pods.map(contentsOf)).toEqual(
          survivors.map(() => ({ commodity: "", amount: 0 })),
        );
        expect(pods.map((pod) => pod.position)).toEqual(
          podsOf(named).map((pod) => pod.position),
        );
        expect(b.rng.combat).toBe(a.rng.combat);
        expect(anonymous.store.nextId).toBe(named.store.nextId);
        released += pods.length;
      }
      expect(released).toBeGreaterThan(0);
    },
  );

  it("should still hold every pod, each null", () => {
    // Arrange
    const world = createWorld(4);
    const trader = spawnTrader(world, 7);

    // Act
    const hold = currentHold(world, trader, { ...CONTENT, goods: [] });

    // Assert
    expect(hold).toEqual([null, null, null, null, null, null, null]);
    expect(npcHoldCount(trader)).toBe(7);
  });
});

describe("the view's cargo space", () => {
  it("should count the held pods against the kind's capacity", () => {
    // Arrange
    const world = createWorld(2);
    const trader = spawnTrader(world, 3);

    // Act
    const space = viewOf(world).cargoSpace(trader.id);

    // Assert
    expect(space.used).toBe(3);
    expect(space.available).toBe(Math.max(0, space.capacity - 3));
  });
});

// Helpers

function viewOf(world: World): WorldView {
  const player = initFlightState(layout);
  player.mode = "inFlight";
  return createWorldView(world, player, layout, 0, undefined, {
    system: FACTS,
  });
}

function spawnTrader(world: World, cargo: number): Entity {
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey: "adder",
      scanClass: "CLASS_NEUTRAL",
      position: vec(100, 200, 300),
      orientation: identity(),
      radius: 30,
      maxEnergy: 85,
      cargo,
      role: "trader",
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

function kill(world: World, victim: Entity, content: DebrisContent): void {
  expect(killShip(world, victim.id, PLAYER_ID, [], { tick: 5, content })).toBe(
    true,
  );
}

function podsOf(world: World): Entity[] {
  return world.store.live.filter((e) => !e.dead && e.specKey === "barrel");
}

interface Contents {
  readonly commodity: string;
  readonly amount: number;
}

function contentsOf(pod: Entity): Contents {
  return { commodity: pod.podCommodity, amount: pod.podAmount };
}

function sumsOf(
  listed: ReturnType<WorldView["holdComposition"]>,
): Map<string, number> {
  return new Map(listed.map((good) => [good.commodity, good.quantity]));
}

function sumsOfPods(pods: readonly (Contents | null)[]): Map<string, number> {
  const sums = new Map<string, number>();
  for (const pod of pods) {
    if (pod === null) continue;
    sums.set(pod.commodity, (sums.get(pod.commodity) ?? 0) + pod.amount);
  }
  return sums;
}

/**
 * The indices of the `count` held pods that survive a death whose combat
 * stream is `stream` (`ShipEntity.m:7829-7877`): the `canFragment` roll, then
 * one roll per pod and 13 placement draws per survivor.
 */
function survivingIndices(stream: number, count: number): number[] {
  const rng = createRngState(stream);
  rngNext(rng);
  const survivors: number[] = [];
  let chance = 70;
  for (let i = 0; i < count && survivors.length < 15; i += 1) {
    if (Math.floor(rngNext(rng) * 100) >= chance) continue;
    if (chance > 10) chance -= 30;
    survivors.push(i);
    for (let draw = 0; draw < 13; draw += 1) rngNext(rng);
  }
  return survivors;
}

/** A combat stream under which exactly `wanted` of `count` pods survive. */
function streamWithSurvivors(count: number, wanted: readonly number[]): number {
  for (let stream = 1; stream < 100_000; stream += 1) {
    const found = survivingIndices(stream, count);
    if (found.join() === wanted.join()) return stream;
  }
  throw new Error("no such stream");
}

/** A world seed whose first trader's pods 0 and 3 of 5 differ. */
function worldSeedWithDistinctPods(): number {
  for (let seed = 1; seed < 100; seed += 1) {
    const world = createWorld(seed);
    const hold = currentHold(world, spawnTrader(world, 5), CONTENT);
    if (hold[0]?.commodity !== hold[3]?.commodity) return seed;
  }
  throw new Error("no such seed");
}

/** A good the draw cannot name: its key is not a legal commodity key. */
function unusableGood(): Commodity {
  const [first] = COMMODITIES;
  if (first === undefined) throw new Error("no commodity in the fixture");
  return { ...first, key: "Not A Key" };
}
