// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The world-level part of snapshot version 7 (FOUND-23, D-09; plan 34-04): the
 * list of running E.C.M. blasts `World.ecmBlasts` and the tick
 * `StationRecord.ecmDueTick` at which the station's own E.C.M. fires. Both
 * print nothing and write no snapshot key while empty or absent, so an existing
 * world hashes as before (D-02). No code of the simulation writes the list
 * before Phase 37 or the tick before Phase 38, so both are set by hand here.
 *
 * The parser's rejection rows are in `snapshot-codec.test.ts`.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { createTestPilotAi } from "../../../src/sim/ai/pilots/test-pilot.js";
import { DEFAULT_LASER_MOUNTS } from "../../../src/sim/combat/mounts.js";
import {
  createPlayerCombatState,
  serializeCombat,
} from "../../../src/sim/combat/state.js";
import type { PlayerCombatState } from "../../../src/sim/combat/state.js";
import type { Command } from "../../../src/sim/commands.js";
import { ZERO_INTENT } from "../../../src/sim/flight/controller.js";
import {
  initFlightState,
  serializeFlight,
} from "../../../src/sim/flight/state.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import type { StepOptions } from "../../../src/sim/flight/step.js";
import { fnv1a32 } from "../../../src/sim/hash.js";
import { identity, vec } from "../../../src/sim/math.js";
import { stepSim } from "../../../src/sim/sim.js";
import { DT } from "../../../src/sim/time.js";
import {
  FIRST_DYNAMIC_ID,
  MAIN_STATION_ID,
  PLAYER_ID,
} from "../../../src/sim/world/ids.js";
import {
  ECM_BLAST_PULSES,
  MAX_ECM_BLASTS,
  MAX_ENTITY_MAGNITUDE,
  MAX_UINT32,
} from "../../../src/sim/world/limits.js";
import {
  sanitizeEcmBlasts,
  sanitizeStation,
} from "../../../src/sim/world/sanitize.js";
import {
  hashWorld,
  serializeEcmBlasts,
  serializeStation,
} from "../../../src/sim/world/serialize.js";
import {
  SnapshotError,
  parseWorldSnapshot,
  restoreWorld,
  snapshotWorld,
} from "../../../src/sim/world/snapshot.js";
import { stepWorld } from "../../../src/sim/world/step.js";
import {
  createStationRecord,
  createWorld,
  isPristineEcmBlasts,
  isPristineStation,
  killEntity,
  commitWorld,
  postAiEvent,
  spawnEntity,
} from "../../../src/sim/world/world.js";
import type { EcmBlast, World } from "../../../src/sim/world/world.js";
import { debrisFixture } from "../../helpers/debris-fixture.js";
import { realHullTable } from "../../helpers/hull-table.js";
import { laveFixture } from "../../helpers/lave.js";
import { realNpcFlightTable } from "../../helpers/npc-flight.js";
import { realNpcWeapons } from "../../helpers/npc-weapons.js";

const fixture = laveFixture();
const { config, layout } = fixture;

const WORLD_SEED = 0x34040007;
/** Far from the station and the planet, so nothing mass-locks the player. */
const FAR = vec(1e7, 0, 0);

const OPTIONS: StepOptions = {
  combat: {
    mounts: DEFAULT_LASER_MOUNTS,
    hulls: realHullTable(),
    npcWeapons: realNpcWeapons(),
    debris: debrisFixture(),
  },
  npcFlight: realNpcFlightTable(),
};

describe("a world without E.C.M. blasts (D-02)", () => {
  it("should start with an empty list that is pristine", () => {
    const world = createWorld(WORLD_SEED);

    expect(world.ecmBlasts).toEqual([]);
    expect(isPristineEcmBlasts(world.ecmBlasts)).toBe(true);
    expect(isPristineEcmBlasts([blast()])).toBe(false);
  });

  it("should add nothing to the hash text and no key to the snapshot", () => {
    // Arrange: a never-spawned world, whose hash text is the flight text alone.
    const player = initFlightState(layout);
    const world = createWorld(WORLD_SEED);

    // Act and assert
    expect(hashWorld(player, world)).toBe(fnv1a32(serializeFlight(player)));
    expect(Object.hasOwn(snapshotWorld(world), "ecmBlasts")).toBe(false);
  });

  it("should restore the same world from an empty and from an absent list", () => {
    // Arrange
    const player = initFlightState(layout);
    const world = populatedWorld();
    const absent = jsonOf(world);
    const empty = { ...jsonOf(world), ecmBlasts: [] };

    // Act
    const parsed = parseWorldSnapshot(empty);
    const fromEmpty = restoreWorld(parsed);
    const fromAbsent = restoreWorld(parseWorldSnapshot(absent));

    // Assert
    expect(Object.hasOwn(parsed, "ecmBlasts")).toBe(false);
    expect(fromEmpty.ecmBlasts).toEqual([]);
    expect(fromAbsent.ecmBlasts).toEqual([]);
    expect(snapshotWorld(fromEmpty)).toEqual(snapshotWorld(fromAbsent));
    expect(hashWorld(player, fromEmpty)).toBe(hashWorld(player, world));
  });
});

describe("the ecm: line of the hash", () => {
  it("should print the owner, the position, the start tick and the pulses left", () => {
    const line = serializeEcmBlasts([
      blast({
        ownerId: 101,
        position: vec(1.5, -2, 0),
        startTick: 240,
        pulsesLeft: 3,
      }),
    ]);

    expect(line).toBe("ecm:101,1.500000,-2.000000,0.000000,240,3");
  });

  it("should print two blasts of one tick in append order, joined by a slash", () => {
    // Arrange
    const first = blast({ ownerId: 102 });
    const second = blast({ ownerId: MAIN_STATION_ID });

    // Act
    const line = serializeEcmBlasts([first, second]);

    // Assert
    expect(line).toBe(
      "ecm:102,0.000000,0.000000,0.000000,40,4/3,0.000000,0.000000,0.000000,40,4",
    );
    expect(line).not.toBe(serializeEcmBlasts([second, first]));
  });

  it("should stand after the station line and before the combat line", () => {
    // Arrange: nothing has spawned, so the text holds no entity section.
    const player = initFlightState(layout);
    const world = createWorld(WORLD_SEED);
    world.station.alert = 3;
    world.ecmBlasts = [blast({ ownerId: PLAYER_ID, pulsesLeft: 1 })];
    const combat = createPlayerCombatState();
    combat.energy -= 1;

    // Act
    const hash = hashWorld(player, world, combat);

    // Assert
    expect(hash).toBe(
      fnv1a32(
        [
          serializeFlight(player),
          "station:3,0,",
          "ecm:100,0.000000,0.000000,0.000000,40,1",
          serializeCombat(combat),
        ].join("\n"),
      ),
    );
  });

  it("should change the hash with every field of a blast", () => {
    // Arrange
    const player = initFlightState(layout);
    const hashWith = (fields: Partial<EcmBlast>): string => {
      const world = populatedWorld();
      world.ecmBlasts = [blast(fields)];
      return hashWorld(player, world);
    };

    // Act
    const hashes = [
      hashWorld(player, populatedWorld()),
      hashWith({}),
      hashWith({ ownerId: 102 }),
      hashWith({ position: vec(1, 0, 0) }),
      hashWith({ position: vec(0, 1, 0) }),
      hashWith({ position: vec(0, 0, 1) }),
      hashWith({ startTick: 41 }),
      hashWith({ pulsesLeft: 3 }),
    ];

    // Assert
    expect(new Set(hashes).size).toBe(hashes.length);
  });

  it("should repair the list before it prints, so a poisoned blast never throws", () => {
    // Arrange
    const player = initFlightState(layout);
    const world = populatedWorld();
    world.ecmBlasts = [blast({ position: vec(Number.NaN, 0, 0) })];

    // Act
    const hash = hashWorld(player, world);

    // Assert
    expect(world.ecmBlasts).toEqual([]);
    expect(hash).toBe(hashWorld(player, populatedWorld()));
  });
});

describe("the blasts through the snapshot", () => {
  it("should round-trip in append order to an equal hash with no shared reference", () => {
    // Arrange: a station blast, the player's, and one whose owner has died.
    const player = initFlightState(layout);
    const world = populatedWorld();
    killEntity(world, 102);
    commitWorld(world);
    const blasts = [
      blast({ ownerId: 102, position: vec(5, -6.25, 7), pulsesLeft: 2 }),
      blast({ ownerId: MAIN_STATION_ID }),
      blast({ ownerId: PLAYER_ID, startTick: MAX_UINT32, pulsesLeft: 1 }),
      blast({ ownerId: 102, startTick: 0 }),
    ];
    world.ecmBlasts = structuredClone(blasts);

    // Act
    const snapshot = snapshotWorld(world);
    const text = JSON.stringify(snapshot);
    const restored = restoreWorld(snapshot);

    // Assert
    expect(world.ecmBlasts).toEqual(blasts);
    expect(restored.ecmBlasts).toEqual(blasts);
    expect(hashWorld(player, restored)).toBe(hashWorld(player, world));
    expect(JSON.stringify(snapshotWorld(restored))).toBe(text);
    // A pulse in the live world must not reach the snapshot or the copy.
    for (const live of world.ecmBlasts) live.pulsesLeft = 4;
    expect(JSON.stringify(snapshot)).toBe(text);
    for (const live of restored.ecmBlasts) live.pulsesLeft = 4;
    expect(JSON.stringify(snapshot)).toBe(text);
  });

  it("should refuse to snapshot a non-finite number and write -0 as 0", () => {
    // Arrange
    const broken = populatedWorld();
    broken.ecmBlasts = [blast({ position: vec(0, Number.NaN, 0) })];
    const endless = populatedWorld();
    endless.ecmBlasts = [blast({ startTick: Number.POSITIVE_INFINITY })];
    const negative = populatedWorld();
    negative.ecmBlasts = [blast({ position: vec(-0, 0, 0) })];

    // Act and assert
    expect(() => snapshotWorld(broken)).toThrow("ecmBlasts[0].position.y");
    expect(() => snapshotWorld(endless)).toThrow("ecmBlasts[0].startTick");
    expect(
      Object.is(snapshotWorld(negative).ecmBlasts?.[0]?.position.x, 0),
    ).toBe(true);
  });

  it.each<[string, unknown]>([
    ["with five pulses left", blast({ pulsesLeft: 5 })],
    ["that is null", null],
    ["without a position", { ...blast(), position: null }],
  ])("should drop an entry %s before it writes", (_name, entry) => {
    // Arrange
    const world = populatedWorld();
    setBlasts(world, [entry, blast({ ownerId: 102 })]);

    // Act
    const restored = restoreWorld(snapshotWorld(world));

    // Assert
    expect(restored.ecmBlasts).toEqual([blast({ ownerId: 102 })]);
  });

  it("should still refuse a world with a queued AI event", () => {
    // Arrange
    const world = populatedWorld();
    world.ecmBlasts = [blast()];
    postAiEvent(world, { to: 101, name: "shipAttacked" });

    // Act and assert
    expect(() => snapshotWorld(world)).toThrow(
      expect.objectContaining({ reason: "queue-not-empty" }),
    );
  });
});

describe("sanitizeEcmBlasts", () => {
  it("should keep every legal blast, its order and the array", () => {
    // Arrange: one owner in two ticks and two owners in one tick are legal.
    const world = populatedWorld();
    const list = [
      blast({ ownerId: 102, startTick: 0, pulsesLeft: 1 }),
      blast({ ownerId: 102, startTick: MAX_UINT32 }),
      blast({ ownerId: MAIN_STATION_ID }),
      blast({ ownerId: PLAYER_ID, position: vec(MAX_ENTITY_MAGNITUDE, 0, 0) }),
      blast({ ownerId: 101 }),
    ];
    const before = structuredClone(list);
    world.ecmBlasts = list;

    // Act
    const repairs = sanitizeEcmBlasts(world);

    // Assert
    expect(repairs).toBe(0);
    expect(world.ecmBlasts).toBe(list);
    expect(world.ecmBlasts).toEqual(before);
  });

  it.each<[string, unknown]>([
    ["null", null],
    ["a number", 7],
    ["an empty object", {}],
    ["pulses left of 0", { ...blast(), pulsesLeft: 0 }],
    ["pulses left of 5", { ...blast(), pulsesLeft: 5 }],
    ["pulses left of 1.5", { ...blast(), pulsesLeft: 1.5 }],
    ["a start tick of -1", { ...blast(), startTick: -1 }],
    ["a start tick of 1.5", { ...blast(), startTick: 1.5 }],
    ["a start tick of 2^32", { ...blast(), startTick: 2 ** 32 }],
    ["a NaN position", { ...blast(), position: vec(0, 0, Number.NaN) }],
    [
      "an infinite position",
      { ...blast(), position: vec(Number.NEGATIVE_INFINITY, 0, 0) },
    ],
    [
      "a position past the magnitude cap",
      { ...blast(), position: vec(2 * MAX_ENTITY_MAGNITUDE, 0, 0) },
    ],
    ["no position", { ...blast(), position: null }],
    ["no owner", { ...blast(), ownerId: 0 }],
    ["a buoy as the owner", { ...blast(), ownerId: 4 }],
    ["a reserved static id as the owner", { ...blast(), ownerId: 99 }],
    ["a fraction as the owner", { ...blast(), ownerId: 101.5 }],
    ["an owner never issued", { ...blast(), ownerId: 103 }],
    ["an extra key", { ...blast(), radius: 6400 }],
  ])("should drop an entry that is or has %s", (_name, entry) => {
    // Arrange
    const world = populatedWorld();
    const kept = [blast({ ownerId: 102 }), blast({ ownerId: PLAYER_ID })];
    setBlasts(world, [kept[0], entry, kept[1]]);

    // Act
    const repairs = sanitizeEcmBlasts(world);

    // Assert
    expect(repairs).toBe(1);
    expect(world.ecmBlasts).toEqual(kept);
    expect(sanitizeEcmBlasts(world)).toBe(0);
  });

  it("should keep the first of two entries with one owner and one start tick", () => {
    // Arrange
    const world = populatedWorld();
    const first = blast({ pulsesLeft: 2 });
    world.ecmBlasts = [first, blast({ pulsesLeft: 4 }), blast({ ownerId: 3 })];

    // Act
    sanitizeEcmBlasts(world);

    // Assert
    expect(world.ecmBlasts).toEqual([first, blast({ ownerId: 3 })]);
  });

  it("should keep 256 blasts and cut 257 to the first 256", () => {
    // Arrange
    const full = populatedWorld();
    full.ecmBlasts = blastRun(MAX_ECM_BLASTS);
    const over = populatedWorld();
    over.ecmBlasts = blastRun(MAX_ECM_BLASTS + 1);

    // Act and assert
    expect(sanitizeEcmBlasts(full)).toBe(0);
    expect(full.ecmBlasts).toEqual(blastRun(256));
    expect(sanitizeEcmBlasts(over)).toBe(1);
    expect(over.ecmBlasts).toEqual(blastRun(256));
  });

  it.each([["null", null] as const, ["an object", {}] as const])(
    "should replace a list that is %s by an empty one",
    (_name, value) => {
      const world = populatedWorld();
      setBlasts(world, value);

      expect(sanitizeEcmBlasts(world)).toBe(1);
      expect(world.ecmBlasts).toEqual([]);
    },
  );

  it("should run in every step, before the hash or a snapshot asks for it", () => {
    // Arrange
    const world = populatedWorld();
    const legal = blast({ ownerId: MAIN_STATION_ID });
    world.ecmBlasts = [blast({ pulsesLeft: 0 }), legal];

    // Act
    stepWorld(world, initFlightState(layout), layout, DT);

    // Assert
    expect(world.ecmBlasts).toEqual([legal]);
  });

  it.each<[string, unknown, boolean]>([
    ["an array with the four fields", Object.assign([], blast()), false],
    [
      "a position that is an array with three coordinates",
      { ...blast(), position: Object.assign([], vec(1, 2, 3)) },
      false,
    ],
    [
      "a hidden coordinate that is no number",
      { ...blast(), position: withHiddenZ(Number.NaN) },
      false,
    ],
    [
      "a hidden coordinate that is no number, beside a foreign key",
      {
        ...blast(),
        position: Object.assign(withHiddenZ(Number.NaN), { w: 1 }),
      },
      false,
    ],
    [
      "a hidden legal coordinate beside a foreign key",
      { ...blast(), position: Object.assign(withHiddenZ(3), { w: 1 }) },
      false,
    ],
    [
      "a hidden legal coordinate",
      { ...blast(), position: withHiddenZ(3) },
      true,
    ],
  ])("should agree with the parser on %s", (_name, entry, legal) => {
    // Arrange
    const world = populatedWorld();
    const forged = { ...jsonOf(world), ecmBlasts: [entry] };
    setBlasts(world, [entry]);

    // Act and assert
    expect(parses(forged)).toBe(legal);
    expect(sanitizeEcmBlasts(world)).toBe(legal ? 0 : 1);
  });

  it("should always agree with the parser on one entry", () => {
    fc.assert(
      fc.property(entryArb(), (entry) => {
        // Arrange
        const world = populatedWorld();
        const forged = { ...jsonOf(world), ecmBlasts: [entry] };
        setBlasts(world, [structuredClone(entry)]);

        // Act
        const repairs = sanitizeEcmBlasts(world);

        // Assert
        expect(repairs).toBe(parses(forged) ? 0 : 1);
      }),
      { numRuns: 500 },
    );
  });

  it("should always leave a list the parser accepts, and find nothing the second time", () => {
    fc.assert(
      fc.property(fc.array(entryArb(), { maxLength: 8 }), (entries) => {
        // Arrange
        const world = populatedWorld();
        setBlasts(world, structuredClone(entries));

        // Act
        sanitizeEcmBlasts(world);
        const once = structuredClone(world.ecmBlasts);
        const list = world.ecmBlasts;
        const again = sanitizeEcmBlasts(world);

        // Assert
        expect(again).toBe(0);
        expect(world.ecmBlasts).toBe(list);
        expect(world.ecmBlasts).toEqual(once);
        expect(restoreWorld(snapshotWorld(world)).ecmBlasts).toEqual(once);
      }),
    );
  });
});

describe("a snapshot taken in the middle of a blast (FOUND-23)", () => {
  it("should restore a world that keeps the same hash over the next 300 steps", () => {
    // Arrange: a populated world in flight, two blasts started in one tick.
    const original = startRun();
    for (let i = 0; i < 60; i += 1) stepRun(original);
    const startTick = original.state.tick - 30;
    original.world.ecmBlasts = [
      blast({ ownerId: 102, position: vec(1e7, 1, 2), startTick }),
      blast({
        ownerId: MAIN_STATION_ID,
        position: layout.station.position,
        startTick,
        pulsesLeft: 3,
      }),
    ];
    const placed = structuredClone(original.world.ecmBlasts);

    // Act
    const text = JSON.stringify(snapshotWorld(original.world));
    const resumed: Run = {
      state: structuredClone(original.state),
      combat: structuredClone(original.combat),
      world: restoreWorld(parseWorldSnapshot(JSON.parse(text) as unknown)),
    };

    // Assert
    expect(hashRun(resumed)).toBe(hashRun(original));
    const start = original.world.store.live[0]?.position;
    for (let i = 0; i < 300; i += 1) {
      stepRun(original);
      stepRun(resumed);
      expect(hashRun(resumed)).toBe(hashRun(original));
    }
    // Nothing pulses or removes a blast before Phase 37, and the ships moved.
    expect(original.world.ecmBlasts).toEqual(placed);
    expect(resumed.world.ecmBlasts).toEqual(placed);
    expect(original.world.store.live[0]?.position).not.toEqual(start);
  });
});

describe("the tick of the station's E.C.M. (FOUND-23, D-09)", () => {
  it("should be absent on a new station, which prints its line as before", () => {
    // Arrange
    const station = createStationRecord();

    // Act and assert
    expect(Object.hasOwn(station, "ecmDueTick")).toBe(false);
    expect(isPristineStation(station)).toBe(true);
    expect(serializeStation({ ...station, wakeAt: 7 })).toBe(
      "station:1,0,;wake:7",
    );
  });

  it.each([
    [0, "station:1,0,;ecm:0"],
    [MAX_UINT32, "station:1,0,;ecm:4294967295"],
  ])(
    "should print, round-trip and survive the repair at %s, alone on the record",
    (tick, line) => {
      // Arrange
      const player = initFlightState(layout);
      const world = createWorld(WORLD_SEED);
      world.station.ecmDueTick = tick;

      // Act
      const repairs = sanitizeStation(world);
      const restored = restoreWorld(parseWorldSnapshot(jsonOf(world)));

      // Assert
      expect(repairs).toBe(0);
      expect(isPristineStation(world.station)).toBe(false);
      expect(serializeStation(world.station)).toBe(line);
      expect(restored.station).toEqual({
        ...createStationRecord(),
        ecmDueTick: tick,
      });
      expect(hashWorld(player, restored)).toBe(hashWorld(player, world));
      expect(hashWorld(player, world)).not.toBe(
        hashWorld(player, createWorld(WORLD_SEED)),
      );
    },
  );

  it("should print as the last tag, after the launch queue", () => {
    const line = serializeStation({
      alert: 3,
      launched: 1,
      marks: [101],
      launchBlockedUntil: 720,
      target: 101,
      distress: { aggressor: 101, sender: 102, tick: 5 },
      wakeAt: 6,
      pending: [{ kind: "police", role: "police", target: 101 }],
      ecmDueTick: 9,
    });

    expect(line).toBe(
      "station:3,1,101,720;tgt:101;dis:101,102,5;wake:6;pend:police.police.101;ecm:9",
    );
  });

  it.each<[string, unknown]>([
    ["-1", -1],
    ["1.5", 1.5],
    ["2^32", 2 ** 32],
    ["NaN", Number.NaN],
    ["a string", "9"],
    ["undefined", undefined],
  ])("should be removed by the sanitizer when it is %s", (_name, value) => {
    // Arrange
    const world = createWorld(WORLD_SEED);
    world.station.wakeAt = 6;
    Reflect.set(world.station, "ecmDueTick", value);

    // Act
    const repairs = sanitizeStation(world);

    // Assert
    expect(repairs).toBe(1);
    expect(world.station).toStrictEqual({
      ...createStationRecord(),
      wakeAt: 6,
    });
    expect(sanitizeStation(world)).toBe(0);
  });

  it("should make the snapshot refuse a non-finite tick", () => {
    // Arrange
    const world = createWorld(WORLD_SEED);
    world.station.ecmDueTick = Number.NaN;

    // Act and assert
    expect(() => snapshotWorld(world)).toThrow("station.ecmDueTick");
  });
});

// Helpers

interface Run {
  readonly state: FlightState;
  readonly combat: PlayerCombatState;
  readonly world: World;
}

/** A blast of ship 101 at the origin, started at tick 40, before its first pulse. */
function blast(fields: Partial<EcmBlast> = {}): EcmBlast {
  return {
    ownerId: FIRST_DYNAMIC_ID,
    position: vec(0, 0, 0),
    startTick: 40,
    pulsesLeft: ECM_BLAST_PULSES,
    ...fields,
  };
}

/** `count` legal blasts of ship 101, one per tick. */
function blastRun(count: number): EcmBlast[] {
  return Array.from({ length: count }, (_, i) => blast({ startTick: i }));
}

/** Loose write access to the list (the corrupt-state tests). */
function setBlasts(world: World, value: unknown): void {
  Reflect.set(world, "ecmBlasts", value);
}

function spawnShip(world: World, index: number): void {
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey: index === 0 ? "adder" : "viper",
      scanClass: "CLASS_NEUTRAL",
      position: vec(FAR.x + 3000 * (index + 1), FAR.y - 400 * index, FAR.z),
      orientation: identity(),
      radius: 40,
      speed: 0,
      // A pilot with a goal: the ship flies and thinks while a run steps.
      ai: createTestPilotAi(0),
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
}

/** A world with two piloted ships, ids 101 and 102, so `nextId` is 103. */
function populatedWorld(): World {
  const world = createWorld(WORLD_SEED);
  spawnShip(world, 0);
  spawnShip(world, 1);
  return world;
}

/** The player launched and parked far out, beside the two ships. */
function startRun(): Run {
  const run: Run = {
    state: initFlightState(layout),
    combat: createPlayerCombatState(),
    world: populatedWorld(),
  };
  stepRun(run, [{ kind: "launch" }]);
  stepRun(run, [{ kind: "skipLaunch" }]);
  run.state.position = FAR;
  run.state.orientation = identity();
  run.state.speed = 0;
  return run;
}

function stepRun(run: Run, commands: Command[] = []): void {
  stepSim(
    run.state,
    run.world,
    layout,
    config,
    ZERO_INTENT,
    commands,
    DT,
    OPTIONS,
    run.combat,
  );
}

function hashRun(run: Run): string {
  return hashWorld(run.state, run.world, run.combat);
}

function jsonOf(world: World): Record<string, unknown> {
  return JSON.parse(JSON.stringify(snapshotWorld(world))) as Record<
    string,
    unknown
  >;
}

/** Whether the parser accepts `input`; any error but its own is a failure. */
function parses(input: unknown): boolean {
  try {
    parseWorldSnapshot(input);
    return true;
  } catch (error) {
    if (error instanceof SnapshotError) return false;
    throw error;
  }
}

/** A position whose `z` is an own property that no key list shows. */
function withHiddenZ(z: number): object {
  return Object.defineProperty({ x: 1, y: 2 }, "z", { value: z });
}

/** One list entry: legal, an array in a record's place, or with leaves at and past their bounds. */
function entryArb(): fc.Arbitrary<unknown> {
  const legal = fc.record({
    ownerId: fc.constantFrom(MAIN_STATION_ID, PLAYER_ID, 101, 102),
    position: fc.record({
      x: fc.constantFrom(0, -7.5, MAX_ENTITY_MAGNITUDE),
      y: fc.constantFrom(0, 12),
      z: fc.constantFrom(0, 1e6),
    }),
    startTick: fc.constantFrom(0, 40, MAX_UINT32),
    pulsesLeft: fc.integer({ min: 1, max: ECM_BLAST_PULSES }),
  });
  const leaf = fc.constantFrom<unknown>(
    -1,
    0,
    1.5,
    2,
    5,
    99,
    103,
    2 ** 32,
    1e13,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    "101",
    null,
    {},
  );
  const wrong = fc
    .tuple(
      legal,
      fc.constantFrom("ownerId", "position", "startTick", "pulsesLeft", "x"),
      leaf,
    )
    .map(([entry, key, value]): unknown => ({ ...entry, [key]: value }));
  const badPosition = fc
    .tuple(legal, fc.constantFrom("x", "y", "z", "w"), leaf)
    .map(([entry, axis, value]): unknown => ({
      ...entry,
      position: { ...entry.position, [axis]: value },
    }));
  const asArray = fc
    .tuple(legal, fc.boolean())
    .map(([entry, whole]): unknown =>
      whole
        ? Object.assign([], entry)
        : { ...entry, position: Object.assign([], entry.position) },
    );
  return fc.oneof(
    { weight: 3, arbitrary: legal },
    wrong,
    badPosition,
    asArray,
    leaf,
  );
}
