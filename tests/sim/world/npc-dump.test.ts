// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * An NPC dumps its cargo (LAW-06, plan 24-12), as Oolite's `dumpCargo` does
 * (`ShipEntity.m:10857-10990`, `OOJSShip.m:2157-2190`, pin 7437f22).
 *
 * The expected eject points are worked out by hand from the numbers of
 * `shipdata.plist` and the model's bounding box, as literals.
 */

import { describe, expect, it } from "vitest";

import { createPriorityAi } from "../../../src/sim/ai/priority.js";
import {
  generateMarket,
  marketSeedForSystem,
} from "../../../src/sim/economy/market.js";
import type { HoldPod } from "../../../src/sim/economy/cargo.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import { clampFrameDelta } from "../../../src/sim/loop.js";
import { add, identity, scale, sub, vec } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import { flightTableFrom, statsFor } from "../../../src/sim/npc/stats.js";
import type { FlightRecord, NpcStepFacts } from "../../../src/sim/npc/stats.js";
import { DT, MAX_STEPS_PER_FRAME } from "../../../src/sim/time.js";
import type { DebrisContent } from "../../../src/sim/world/debris.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import {
  dumpOneNpcPod,
  scheduleNpcDump,
  stepNpcDumps,
} from "../../../src/sim/world/npc-dump.js";
import {
  currentHold,
  npcHoldCount,
  npcHoldScoop,
} from "../../../src/sim/world/npc-hold.js";
import { retireShip } from "../../../src/sim/world/retire.js";
import type { RetireReason } from "../../../src/sim/world/retire.js";
import { hashWorld } from "../../../src/sim/world/serialize.js";
import {
  parseWorldSnapshot,
  restoreWorld,
  snapshotWorld,
} from "../../../src/sim/world/snapshot.js";
import { stepWorld } from "../../../src/sim/world/step.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { commoditiesFixture } from "../../helpers/commodities.js";
import {
  debrisFixtureWithBoxes,
  FIXTURE_POD,
} from "../../helpers/debris-fixture.js";
import { sceneView } from "../../helpers/jettison-scenario.js";
import { laveFixture } from "../../helpers/lave.js";
import { realNpcFlightTable } from "../../helpers/npc-flight.js";
import {
  FAR,
  playerInFlight,
  spawnPiece,
} from "../../helpers/scoop-scenario.js";

describe("dumpOneNpcPod", () => {
  it("should throw the front pod of the hold out of the ship's eject point", () => {
    // Arrange
    const world = createWorld(24);
    const trader = spawnTrader(world, 3);
    const hold = currentHold(world, trader, CONTENT);

    // Act
    const pod = dump(world, trader);

    // Assert: aft_eject_position "0.0 -13.25 -23.8" lies inside the Cobra's box
    // grown by the pod's radius of 5.7986 m, and three steps of that radius
    // along its direction (0, -0.48642, 0.87372) are the first to leave it
    // below, at y = -13.25 - 3 x 2.82057 and z = 23.8 + 3 x 5.06638.
    expect(contentsOf(pod)).toEqual(hold[0]);
    expectClose(sub(pod.position, trader.position), vec(0, -21.7117, 38.9991));
    expect(currentHold(world, trader, CONTENT)).toEqual(hold.slice(1));
  });

  it("should throw it out from behind the bounding box of a ship without an eject point", () => {
    // Arrange: every compiled kind authors a point, so the Cobra gets a record
    // without one.
    const world = createWorld(24);
    const trader = spawnTrader(world, 3);
    const flight = flightTableFrom([{ ...RECORD, key: trader.specKey }]);

    // Act
    const pod = dump(world, trader, { flight, debris: CONTENT });

    // Assert: the model ends at z = -37.9071 (`oolite_cobra3.dat`), so Oolite's
    // point is -37.9071 - 5.7986, and Wegolite's is the same behind the ship.
    expectClose(sub(pod.position, trader.position), vec(0, 0, 43.7057));
  });

  it("should turn the eject point with the ship", () => {
    // A half turn about y: ahead is now +z, so behind is -z.
    const world = createWorld(24);
    const trader = spawnTrader(world, 1);
    trader.orientation = { w: 0, x: 0, y: 1, z: 0 };

    const pod = dump(world, trader);

    expectClose(sub(pod.position, trader.position), vec(0, -21.7117, -38.9991));
  });

  it("should push the ship back with the momentum of the pod (ShipEntity.m:10955)", () => {
    const world = createWorld(24);
    const trader = spawnTrader(world, 1);

    const pod = dump(world, trader);

    // The Cobra's hull weighs 214,737.6875 kg.
    expectClose(
      trader.velocity,
      scale(pod.velocity, -FIXTURE_POD.mass / 214_737.6875),
    );
    expect(trader.velocity).not.toEqual(vec(0, 0, 0));
  });

  it("should tell a pirate in scan once, naming the pod and the trader", () => {
    const world = createWorld(24);
    const trader = spawnTrader(world, 2);
    const pirate = spawnPirate(world);

    const pod = dump(world, trader);

    expect(world.aiQueue).toEqual([
      { to: pirate.id, name: "cargoDumpedNearby", a: pod.id, b: trader.id },
    ]);
  });

  it("should throw out a pod without contents when the content names no goods", () => {
    const world = createWorld(24);
    const trader = spawnTrader(world, 2);

    const pod = dump(world, trader, factsWith(debrisFixtureWithBoxes()));

    expect(contentsOf(pod)).toEqual({ commodity: "", amount: 0 });
    expect(npcHoldCount(trader)).toBe(1);
  });

  it("should keep the pod and tell nobody when the world is too full", () => {
    // Arrange
    const world = createWorld(24);
    const trader = spawnTrader(world, 2);
    spawnPirate(world);
    fillTo(world, 244);
    const before = hashWorld(PLAYER, world);

    // Act
    const pod = tryDump(world, trader, FACTS);

    // Assert
    expect(pod).toBeUndefined();
    expect(world.aiQueue).toEqual([]);
    expect(npcHoldCount(trader)).toBe(2);
    expect(hashWorld(PLAYER, world)).toBe(before);
  });

  it.each([
    { gap: 60, dumped: 1 },
    { gap: 61, dumped: 2 },
  ])(
    "should have thrown out $dumped pods after a second call $gap ticks later",
    ({ gap, dumped }) => {
      // More than 0.5 s must pass (ShipEntity.m:10871); a tick is 1/120 s.
      const world = createWorld(24);
      const trader = spawnTrader(world, 3);
      dump(world, trader);

      tryDump(world, trader, FACTS, DUMP_TICK + gap);

      expect(npcHoldCount(trader)).toBe(3 - dumped);
    },
  );

  it("should not space the next dump by one the world was too full for", () => {
    const world = createWorld(24);
    const trader = spawnTrader(world, 2);
    fillTo(world, 244);
    tryDump(world, trader, FACTS);
    world.store.live[1]!.dead = true;
    world.store.commit();

    const pod = tryDump(world, trader, FACTS, DUMP_TICK + 1);

    expect(pod).toBeDefined();
  });

  it.each<[string, number, NpcStepFacts | undefined]>([
    ["an empty hold", 0, factsWith(debrisFixtureWithBoxes())],
    ["no step facts", 2, undefined],
    ["no debris content", 2, { flight: realNpcFlightTable() }],
    [
      "no hull record for the ship",
      2,
      factsWith({ ...debrisFixtureWithBoxes(), hulls: new Map() }),
    ],
  ])("should change nothing with %s", (_, cargo, facts) => {
    const world = createWorld(24);
    const trader = spawnTrader(world, cargo);
    const before = hashWorld(PLAYER, world);

    expect(tryDump(world, trader, facts)).toBeUndefined();
    expect(hashWorld(PLAYER, world)).toBe(before);
  });
});

describe("scheduleNpcDump", () => {
  it("should throw one pod out at once and then one every 0.75 s, in hold order", () => {
    // Arrange
    const scene = trading(4);
    const hold = holdOf(scene);

    // Act
    schedule(scene, 3);
    run(scene, 240);

    // Assert
    expect(dumpsOf(scene)).toEqual([
      { after: 0, pod: hold[0] },
      { after: 90, pod: hold[1] },
      { after: 180, pod: hold[2] },
    ]);
    expect(holdOf(scene)).toEqual(hold.slice(3));
  });

  it("should use up a call that finds the hold empty", () => {
    const scene = trading(2);

    schedule(scene, 3);
    run(scene, 180);
    npcHoldScoop(scene.trader, GOLD);
    run(scene, 180);

    expect(dumpTimes(scene)).toEqual([0, 90]);
    expect(holdOf(scene)).toEqual([GOLD]);
  });

  it("should throw out a pod scooped after the call was queued", () => {
    const scene = trading(1);

    schedule(scene, 3);
    run(scene, 60);
    npcHoldScoop(scene.trader, GOLD);
    run(scene, 180);

    expect(dumpsOf(scene)[1]).toEqual({ after: 90, pod: GOLD });
    expect(dumpTimes(scene)).toEqual([0, 90]);
  });

  it("should add the calls of a second schedule to those of the first", () => {
    // Worked out by hand from OOJSShip.m:2185-2187 and ShipEntity.m:10871: the
    // calls at 30 and 120 come 30 ticks after a dump, so the spacing refuses
    // them, and they are used up.
    const scene = trading(4);

    schedule(scene, 3);
    run(scene, 30);
    schedule(scene, 2);
    const queued = scene.trader.dumpDue.map((due) => due - START);
    run(scene, 150);

    expect(queued).toEqual([90, 120, 180]);
    expect(dumpTimes(scene)).toEqual([0, 90, 180]);
    expect(npcHoldCount(scene.trader)).toBe(1);
    expect(scene.trader.dumpDue).toEqual([]);
  });

  it("should use up a call the world is too full for, and keep its pod for the next", () => {
    // Arrange
    const scene = trading(3);
    const hold = holdOf(scene);
    schedule(scene, 3);
    run(scene, 89);

    // Act: full on the second call only.
    const before = scene.world.store.live.length;
    fillTo(scene.world, 244);
    run(scene, 1);
    for (const piece of scene.world.store.live.slice(before)) piece.dead = true;
    run(scene, 270);

    // Assert
    expect(dumpsOf(scene)).toEqual([
      { after: 0, pod: hold[0] },
      { after: 180, pod: hold[1] },
    ]);
    expect(holdOf(scene)).toEqual([hold[2]]);
  });

  it.each([0, 65, -1, 1.5, Number.NaN])(
    "should do nothing with a count of %s (OOJSShip.m:2178-2182)",
    (count) => {
      const scene = trading(3);
      const before = hashOf(scene);

      schedule(scene, count);

      expect(hashOf(scene)).toBe(before);
    },
  );

  it("should accept a count of 64", () => {
    const scene = trading(3);

    schedule(scene, 64);

    expect(scene.trader.dumpDue).toEqual(
      Array.from({ length: 63 }, (_, i) => START + 90 * (i + 1)),
    );
  });

  it("should keep the 256 earliest calls of a queue that would grow past them", () => {
    // Five schedules of 64 queue 315 calls: five on each of 63 ticks. The
    // earliest 256 are five on each of the first 51, and one on the 52nd.
    const scene = trading(0);

    for (let i = 0; i < 5; i += 1) schedule(scene, 64);

    const { dumpDue } = scene.trader;
    expect(dumpDue).toHaveLength(256);
    expect(dumpDue.slice(-2)).toEqual([START + 90 * 51, START + 90 * 52]);
  });

  it("should go on after a restore as the uninterrupted world does", () => {
    // Arrange
    const scene = trading(3);
    schedule(scene, 3);
    run(scene, 45);

    // Act
    const restored = restore(scene);
    const { dumpDue, lastDumpTick } = restored.trader;
    run(scene, 180);
    run(restored, 180);

    // Assert
    expect(dumpDue).toEqual([START + 90, START + 180]);
    expect(lastDumpTick).toBe(START);
    expect(dumpTimes(restored)).toEqual([0, 90, 180]);
    expect(hashOf(restored)).toBe(hashOf(scene));
  });

  it.each([30, 144])("should hash every tick at %i Hz as at 60 Hz", (hz) => {
    const reference = replay(60);

    expect(reference.times).toEqual([10, 100, 190]);
    expect(replay(hz)).toEqual(reference);
  });
});

describe("stepNpcDumps", () => {
  it("should tell a pirate in scan once for the pod of a due call", () => {
    const { world, trader } = queued();
    const pirate = spawnPirate(world);

    stepNpcDumps(world, START + 90, FACTS, () => sceneView(world));

    const pod = world.store.live.at(-1);
    expect(world.aiQueue).toEqual([
      { to: pirate.id, name: "cargoDumpedNearby", a: pod?.id, b: trader.id },
    ]);
  });

  it.each<[string, NpcStepFacts | undefined]>([
    ["no step facts", undefined],
    ["no debris content", { flight: realNpcFlightTable() }],
  ])("should keep a due call with %s", (_, facts) => {
    const scene = queued();
    const before = hashOf(scene);

    stepNpcDumps(scene.world, START + 90, facts, () => sceneView(scene.world));

    expect(hashOf(scene)).toBe(before);
  });

  it.each<RetireReason>(["docked", "jumped", "landed"])(
    "should drop the queued calls of a ship that has %s (FIDELITY E-356)",
    (reason) => {
      const scene = trading(3);
      schedule(scene, 3);
      retireShip(scene.world, scene.trader.id, reason);

      run(scene, 200);

      expect(dumpTimes(scene)).toEqual([0]);
    },
  );

  it("should throw nothing out of a dead ship", () => {
    const { world, trader } = queued();
    trader.dead = true;

    stepNpcDumps(world, START + 90, FACTS, () => sceneView(world));

    expect(npcHoldCount(trader)).toBe(2);
  });
});

describe("flightTableFrom and the eject point", () => {
  it("should carry the compiled point in Wegolite's axes", () => {
    const { aftEjectPosition } = statsFor(realNpcFlightTable(), "python");

    // aft_eject_position "0.0 -19.0 -77.0"
    expect(aftEjectPosition).toEqual(vec(0, -19, 77));
  });

  it.each<[string, Partial<FlightRecord>]>([
    ["has none", {}],
    ["is not finite", { aftEjectPosition: [0, Number.NaN, 1] }],
  ])(
    "should carry no point, and keep the other stats, when the record %s",
    (_, point) => {
      const table = flightTableFrom([{ ...RECORD, ...point }]);

      const stats = statsFor(table, RECORD.key);

      expect(stats).not.toHaveProperty("aftEjectPosition");
      expect(stats.maxFlightSpeed).toBe(RECORD.maxFlightSpeed);
    },
  );
});

// Helpers

const { system, layout } = laveFixture();
const COMMODITIES = commoditiesFixture();
const FLIGHT = realNpcFlightTable();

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

const FACTS: NpcStepFacts = { flight: FLIGHT, debris: CONTENT };

const PLAYER = playerInFlight();

/** The tick of a lone dump. */
const DUMP_TICK = 9;

/** The tick a scene starts on. */
const START = PLAYER.tick;

const GOLD: HoldPod = { commodity: "gold", amount: 9 };

const RECORD: FlightRecord = {
  key: "freighter",
  maxFlightSpeed: 200,
  maxFlightRoll: 2,
  maxFlightPitch: 1,
  thrust: 20,
  mass: 5_000,
  forwardWeapon: "EQ_WEAPON_PULSE_LASER",
};

function factsWith(debris: DebrisContent): NpcStepFacts {
  return { flight: realNpcFlightTable(), debris };
}

/** A Cobra Mk III trader at rest, 5 km ahead of the player, without an AI. */
function spawnTrader(world: World, cargo: number): Entity {
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey: "cobra3-trader",
      scanClass: "CLASS_NEUTRAL",
      position: add(FAR, vec(0, 0, -5_000)),
      orientation: identity(),
      radius: 72,
      maxEnergy: 256,
      cargo,
      role: "trader",
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

/** A pirate 3 km beside the trader. */
function spawnPirate(world: World): Entity {
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey: "mamba",
      scanClass: "CLASS_NEUTRAL",
      position: add(FAR, vec(3_000, 0, -5_000)),
      orientation: identity(),
      radius: 30,
      maxEnergy: 85,
      ai: createPriorityAi("pirate", 0),
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

function tryDump(
  world: World,
  trader: Entity,
  facts: NpcStepFacts | undefined,
  tick = DUMP_TICK,
): Entity | undefined {
  return dumpOneNpcPod(world, trader, tick, facts, () => sceneView(world));
}

/** One dump that must succeed. */
function dump(
  world: World,
  trader: Entity,
  facts: NpcStepFacts = FACTS,
): Entity {
  const pod = tryDump(world, trader, facts);
  if (pod === undefined) throw new Error("nothing was dumped");
  return pod;
}

/** A trader in a world that `stepWorld` runs. */
interface Scene {
  readonly world: World;
  readonly trader: Entity;
  readonly player: FlightState;
}

function trading(cargo: number): Scene {
  const world = createWorld(24);
  return { world, trader: spawnTrader(world, cargo), player: playerInFlight() };
}

/** A trader that threw out one of 3 pods, with a call queued 90 ticks later. */
function queued(): Scene {
  const scene = trading(3);
  schedule(scene, 2);
  return scene;
}

function schedule({ world, trader, player }: Scene, count: number): void {
  scheduleNpcDump(world, trader, count, player.tick, FACTS, () =>
    sceneView(world, player),
  );
}

function run({ world, player }: Scene, ticks: number): void {
  for (let i = 0; i < ticks; i += 1) {
    player.tick += 1;
    stepWorld(world, player, layout, DT, undefined, FACTS);
  }
}

/** The scene from its snapshot, through JSON. */
function restore({ world, trader, player }: Scene): Scene {
  const json: unknown = JSON.parse(JSON.stringify(snapshotWorld(world)));
  const back = restoreWorld(parseWorldSnapshot(json));
  const ship = back.store.get(trader.id);
  if (ship === undefined) throw new Error("the trader was not restored");
  return { world: back, trader: ship, player: structuredClone(player) };
}

function holdOf({ world, trader }: Scene): readonly (HoldPod | null)[] {
  return currentHold(world, trader, CONTENT);
}

/** The pods thrown out so far, with their ticks since the start. */
function dumpsOf({ world }: Scene): { after: number; pod: HoldPod }[] {
  return world.store.live
    .filter((entity) => entity.kind === "cargo")
    .map((pod) => ({ after: pod.spawnTick - START, pod: contentsOf(pod) }));
}

function dumpTimes(scene: Scene): number[] {
  return dumpsOf(scene).map(({ after }) => after);
}

function hashOf({ world, player }: Scene): string {
  return hashWorld(player, world);
}

/** Every tick's hash of 240 ticks with a schedule of 3 on tick 10, and the dumps. */
function replay(hz: number): { hashes: string[]; times: number[] } {
  const scene = trading(4);
  const hashes: string[] = [];
  let accumulator = 0;
  while (hashes.length < 240) {
    accumulator += clampFrameDelta(1 / hz);
    for (
      let steps = 0;
      accumulator >= DT && steps < MAX_STEPS_PER_FRAME && hashes.length < 240;
      steps += 1
    ) {
      run(scene, 1);
      if (scene.player.tick === START + 10) schedule(scene, 3);
      accumulator -= DT;
      hashes.push(hashOf(scene));
    }
  }
  return { hashes, times: dumpTimes(scene) };
}

function contentsOf(pod: Entity): HoldPod {
  return { commodity: pod.podCommodity, amount: pod.podAmount };
}

/** Add pods far away until `world` holds `count` live entities. */
function fillTo(world: World, count: number): void {
  while (world.store.live.length < count) {
    spawnPiece(world, vec(100_000 + 1_000 * world.store.live.length, 0, 0));
  }
}

function expectClose(actual: Vec3, expected: Vec3): void {
  for (const axis of ["x", "y", "z"] as const) {
    expect(actual[axis], axis).toBeCloseTo(expected[axis], 3);
  }
}
