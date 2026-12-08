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

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import type { Commodity } from "../../../src/content/types.js";
import { conditionCargoIsProfitableHere } from "../../../src/sim/ai/priority/conditions-route.js";
import { npcScoopFacts } from "../../../src/sim/combat/scoop.js";
import type { HoldPod } from "../../../src/sim/economy/cargo.js";
import {
  generateMarket,
  marketSeedForSystem,
} from "../../../src/sim/economy/market.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import { identity, vec } from "../../../src/sim/math.js";
import type { AiSystemFacts } from "../../../src/sim/npc/stats.js";
import { createRngState, rngNext } from "../../../src/sim/rng.js";
import { createShipControl } from "../../../src/sim/world/control-impl.js";
import type {
  DebrisContent,
  PodMarketEntry,
} from "../../../src/sim/world/debris.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import { PLAYER_ID } from "../../../src/sim/world/ids.js";
import { killShip } from "../../../src/sim/world/kill.js";
import { MAX_ENTITY_CARGO } from "../../../src/sim/world/limits.js";
import {
  currentHold,
  npcHoldCommitDump,
  npcHoldCount,
  npcHoldFront,
  npcHoldScoop,
} from "../../../src/sim/world/npc-hold.js";
import { serializeEntity } from "../../../src/sim/world/serialize.js";
import { createWorldView } from "../../../src/sim/world/view-impl.js";
import type { WorldView } from "../../../src/sim/world/view.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { rowSystemFacts } from "../../helpers/ai-facts.js";
import { committedAiTrafficContent } from "../../helpers/ai-world.js";
import { commoditiesFixture } from "../../helpers/commodities.js";
import { debrisFixture } from "../../helpers/debris-fixture.js";
import { laveFixture } from "../../helpers/lave.js";
import { startedComponent } from "../ai/priority/replay.js";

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
  it("should release, at each surviving index, the pod the hold held there, whose good the AI's view lists", () => {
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

      // Assert: pod for pod, and the view listed the goods of those same pods.
      expect(podsOf(world).map(contentsOf)).toEqual(
        survivors.map((index) => seen[index]),
      );
      expect(listed.map((good) => good.commodity).sort()).toEqual(
        [...new Set(seen.map((pod) => pod?.commodity))].sort(),
      );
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

  it.each([
    { cargo: 199, available: 1 },
    { cargo: 200, available: 0 },
  ])(
    "should leave an Anaconda with $cargo pods room for $available, as its scoop does, of a capacity of 250",
    ({ cargo, available }) => {
      // FIDELITY E-136: no ship holds more than 200 pods.
      const shipKinds = committedAiTrafficContent().ai?.shipKinds ?? [];
      const world = createWorld(2);
      const anaconda = spawnTrader(world, cargo, "anaconda");

      const space = viewOf(world, { ...FACTS, shipKinds }).cargoSpace(
        anaconda.id,
      );
      const scoop = npcScoopFacts(world, anaconda, shipKinds);

      expect(space).toEqual({ capacity: 250, used: cargo, available });
      expect(scoop).toMatchObject({ capacityPods: cargo + available });
    },
  );
});

describe("dumps and scoops change the hold", () => {
  it("should equal a plain array after any sequence of dumps and scoops", () => {
    const pod: fc.Arbitrary<HoldPod> = fc.record({
      commodity: fc.constantFrom("food", "gold", "gem_stones", "slaves"),
      amount: fc.integer({ min: 1, max: 1_000_000 }),
    });
    const operation = fc.oneof(
      fc.constant({ kind: "dump" as const }),
      fc.record({ kind: fc.constant("scoop" as const), pod }),
    );
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 0xffffffff }),
        fc.nat({ max: 12 }),
        fc.array(operation, { maxLength: 40 }),
        (seed, cargo, operations) => {
          // Arrange
          const world = createWorld(seed);
          const trader = spawnTrader(world, cargo);
          const model = [...currentHold(world, trader, CONTENT)];

          for (const op of operations) {
            // Act
            if (op.kind === "scoop") {
              npcHoldScoop(trader, op.pod);
              model.unshift(op.pod);
            } else {
              expect(npcHoldFront(world, trader, CONTENT)).toEqual(model[0]);
              npcHoldCommitDump(trader);
              model.shift();
            }

            // Assert
            expect(currentHold(world, trader, CONTENT)).toEqual(model);
            expect(npcHoldCount(trader)).toBe(model.length);
          }
          expect(trader.cargo).toBe(cargo);
        },
      ),
    );
  });

  it("should keep Entity.cargo at the spawn count through a scoop and dumps", () => {
    // Arrange
    const world = createWorld(6);
    const trader = spawnTrader(world, 2);

    // Act: the scooped pod leaves first, then a spawn pod.
    npcHoldScoop(trader, { commodity: "gold", amount: 9 });
    npcHoldCommitDump(trader);
    npcHoldCommitDump(trader);

    // Assert
    expect(trader.cargo).toBe(2);
    expect(npcHoldCount(trader)).toBe(1);
  });

  it("should change nothing on a peek, so a refused dump leaves the ship as it was", () => {
    // Arrange: a scooped pod in front of the spawn pods.
    const world = createWorld(6);
    const trader = spawnTrader(world, 4);
    npcHoldScoop(trader, { commodity: "gold", amount: 9 });
    const before = serializeEntity(trader);

    // Act
    const front = npcHoldFront(world, trader, CONTENT);

    // Assert
    expect(front).toEqual({ commodity: "gold", amount: 9 });
    expect(serializeEntity(trader)).toBe(before);
    expect(npcHoldCount(trader)).toBe(5);
  });

  it("should tell an anonymous front pod (null) from an empty hold (undefined)", () => {
    // Arrange
    const world = createWorld(6);
    const trader = spawnTrader(world, 1);

    // Act / Assert
    expect(npcHoldFront(world, trader, debrisFixture())).toBeNull();
    npcHoldCommitDump(trader);
    expect(npcHoldFront(world, trader, CONTENT)).toBeUndefined();
    const empty = serializeEntity(trader);
    npcHoldCommitDump(trader);
    expect(serializeEntity(trader)).toBe(empty);
  });

  it("should refuse a scoop into a hold of MAX_ENTITY_CARGO pods", () => {
    // Arrange
    const world = createWorld(6);
    const trader = spawnTrader(world, MAX_ENTITY_CARGO);

    // Act
    const refused = npcHoldScoop(trader, { commodity: "gold", amount: 9 });
    npcHoldCommitDump(trader);
    const taken = npcHoldScoop(trader, { commodity: "gold", amount: 9 });

    // Assert
    expect([refused, taken]).toEqual([false, true]);
    expect(npcHoldCount(trader)).toBe(MAX_ENTITY_CARGO);
  });

  it("should show the changed hold to the AI's view", () => {
    // Arrange: the whole spawn hold dumped, one pod scooped.
    const world = createWorld(2);
    const trader = spawnTrader(world, 2);
    npcHoldCommitDump(trader);
    npcHoldCommitDump(trader);
    npcHoldScoop(trader, { commodity: "gold", amount: 9 });

    // Act
    const view = viewOf(world);

    // Assert
    expect(sumsOf(view.holdComposition(trader.id))).toEqual(
      new Map([["gold", 9]]),
    );
    expect(view.cargoSpace(trader.id).used).toBe(1);
  });
});

describe("what the AI's view counts for a pod (ShipEntity.m:7235-7267)", () => {
  it.each(["gold", "gem_stones"])(
    "should count 1 for each spawn pod of %s while its release carries the drawn amount",
    (key) => {
      // Arrange: a market with that one good, so every pod holds it.
      const only = oneSystem([key]);
      const world = createWorld(8);
      const trader = spawnTrader(world, 4);
      trader.rng.combat = streamWithSurvivors(4, [1]);
      const held = currentHold(world, trader, only.content)[1];

      // Act
      const listed = viewOf(world, only.facts).holdComposition(trader.id);
      kill(world, trader, only.content);

      // Assert: a template pod counts 1 (Universe.m:9334-9346); the pod that
      // leaves has its own amount (Universe.m:3863-3878).
      expect(listed).toEqual([{ commodity: key, quantity: 4 }]);
      expect(podsOf(world).map(contentsOf)).toEqual([held]);
      expect(held?.amount).toBeGreaterThan(1);
    },
  );

  it("should count a scooped pod at its real amount, next to spawn pods at 1 each", () => {
    // Arrange: 3 spawn pods of gold, one dumped, and two scooped pods.
    const only = oneSystem(["gold", "gem_stones"], ["gold"]);
    const world = createWorld(8);
    const trader = spawnTrader(world, 3);
    npcHoldCommitDump(trader);
    npcHoldScoop(trader, { commodity: "gold", amount: 9 });
    npcHoldScoop(trader, { commodity: "gem_stones", amount: 30 });

    // Act
    const listed = viewOf(world, only.facts).holdComposition(trader.id);

    // Assert
    expect(listed).toEqual([
      { commodity: "gold", quantity: 11 },
      { commodity: "gem_stones", quantity: 30 },
    ]);
  });

  it("should make a hold of 1 t Computers and one Gem-Stones pod profitable as spawn pods, not as scooped ones", () => {
    // Arrange: at economy 5 Computers earn 0.24 a tonne and Gem-Stones lose
    // 0.07 a gram; a Gem-Stones pod holds 4 g or more, so 0.24 - 0.07 is a
    // profit and 0.24 - 4 x 0.07 a loss.
    const two = oneSystem(["computers", "gem_stones"]);
    const { world, trader } = traderWithOneOfEach(two.content);
    const pods = currentHold(world, trader, two.content);

    // Act: the same two pods, first as the ship spawned, then scooped.
    const asSpawned = isProfitable(world, trader, two.facts);
    npcHoldCommitDump(trader);
    npcHoldCommitDump(trader);
    for (const pod of [...pods].reverse()) {
      if (pod !== null) npcHoldScoop(trader, pod);
    }
    const asScooped = isProfitable(world, trader, two.facts);

    // Assert
    expect(currentHold(world, trader, two.content)).toEqual(pods);
    expect([asSpawned, asScooped]).toEqual([true, false]);
  });
});

describe("a kill after dumps and scoops releases what is left", () => {
  it("should take exactly 2 survival draws for 5 spawned pods of which 3 were dumped", () => {
    let movedByTheDump = 0;
    for (let seed = 1; seed <= 24; seed += 1) {
      // Arrange: the same death stream over 5 - 3 pods, 2 pods and 5 pods.
      const dumped = createWorld(seed);
      const two = createWorld(seed);
      const five = createWorld(seed);
      const trader = spawnTrader(dumped, 5);
      const hold = currentHold(dumped, trader, CONTENT);
      const survivors = survivingIndices(trader.rng.combat, 2);
      for (let i = 0; i < 3; i += 1) npcHoldCommitDump(trader);

      // Act
      kill(dumped, trader, CONTENT);
      kill(two, spawnTrader(two, 2), CONTENT);
      kill(five, spawnTrader(five, 5), CONTENT);

      // Assert: the pieces after the pods (their draws follow the pods') are
      // those of a ship with 2 pods, and the pods are the two never dumped.
      expect(piecesOf(dumped)).toEqual(piecesOf(two));
      expect(podsOf(dumped).map(contentsOf)).toEqual(
        survivors.map((index) => hold[index + 3]),
      );
      if (piecesOf(dumped).join() !== piecesOf(five).join()) {
        movedByTheDump += 1;
      }
    }
    expect(movedByTheDump).toBeGreaterThan(0);
  });

  it("should release a scooped pod when index 0 survives", () => {
    // Arrange: one scooped pod in front of three spawn pods; only index 0 lives.
    const world = createWorld(3);
    const trader = spawnTrader(world, 3);
    npcHoldScoop(trader, { commodity: "gold", amount: 9 });
    trader.rng.combat = streamWithSurvivors(4, [0]);

    // Act
    kill(world, trader, CONTENT);

    // Assert
    expect(podsOf(world).map(contentsOf)).toEqual([
      { commodity: "gold", amount: 9 },
    ]);
  });
});

// Helpers

/** Every released piece, without what it carries. */
function piecesOf(world: World): string[] {
  return world.store.live
    .filter((e) => !e.dead)
    .map((e) => serializeEntity({ ...e, podCommodity: "", podAmount: 0 }));
}

function viewOf(world: World, facts: AiSystemFacts = FACTS): WorldView {
  const player = initFlightState(layout);
  player.mode = "inFlight";
  return createWorldView(world, player, layout, 0, undefined, {
    system: facts,
  });
}

/** A system that trades only `keys`, of which only `stocked` are in stock. */
function oneSystem(
  keys: readonly string[],
  stocked: readonly string[] = keys,
): { readonly content: DebrisContent; readonly facts: AiSystemFacts } {
  const goods = COMMODITIES.filter((good) => keys.includes(good.key));
  const market = keys.map((key) => ({
    key,
    quantity: stocked.includes(key) ? 20 : 0,
  }));
  return {
    content: { ...debrisFixture(), goods, market },
    facts: { ...rowSystemFacts(), goods, market },
  };
}

/** A trader whose two spawn pods are of two different goods. */
function traderWithOneOfEach(content: DebrisContent): {
  readonly world: World;
  readonly trader: Entity;
} {
  for (let seed = 1; seed < 100; seed += 1) {
    const world = createWorld(seed);
    const trader = spawnTrader(world, 2);
    const [a, b] = currentHold(world, trader, content);
    if (a?.commodity !== b?.commodity) return { world, trader };
  }
  throw new Error("no such seed");
}

/** The trader tree's profit test on a fresh AI component (no cached answer). */
function isProfitable(
  world: World,
  trader: Entity,
  facts: AiSystemFacts,
): boolean {
  const view = viewOf(world, facts);
  return conditionCargoIsProfitableHere({
    self: trader.id,
    view,
    ctl: createShipControl(world, trader.id, view.tick),
    ai: startedComponent("replay", view.tick),
    random: () => 0.5,
  });
}

function spawnTrader(world: World, cargo: number, specKey = "adder"): Entity {
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey,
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
