// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The malformed-input half of `spawnEntity`'s refusal contract (FOUND-16,
 * review IN-02). Input the type system cannot rule out (deserialised data,
 * future script hooks) is refused as `malformed` before any domain check and
 * never throws. Expected values come from the rule: a refusal never moves
 * `store.nextId`, the live array or `world.rng.s`, and the next valid spawn
 * receives the id the counter showed before the refusal.
 */

import { describe, expect, it } from "vitest";

import type { AiComponent } from "../../../src/sim/ai/types.js";
import { identity, vec } from "../../../src/sim/math.js";
import type { SpawnInit } from "../../../src/sim/world/entity.js";
import { MAX_ENTITIES } from "../../../src/sim/world/ids.js";
import {
  MAX_ENTITY_MISSILES,
  MAX_ESCAPE_PODS,
  MAX_HEAT_INSULATION,
  MAX_SHIP_TEMPERATURE,
  MAX_UINT32,
  MIN_HEAT_INSULATION,
} from "../../../src/sim/world/limits.js";
import { createEntityStore } from "../../../src/sim/world/store.js";
import {
  SPAWN_REFUSALS,
  createWorld,
  spawnEntity,
} from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { V5_SCALARS } from "../../helpers/v5-fields.js";

function init(overrides: Record<string, unknown> = {}): SpawnInit {
  return {
    kind: "ship",
    specKey: "viper",
    scanClass: "CLASS_POLICE",
    position: vec(100, 200, 300),
    orientation: identity(),
    radius: 50,
    speed: 10,
    ...overrides,
  };
}

function aiOf(overrides: Record<string, unknown> = {}): AiComponent {
  return {
    aiKey: "test-pilot",
    params: Object.create(null) as AiComponent["params"],
    wakeTick: 0,
    nextThinkTick: 0,
    ...overrides,
  };
}

type Row = readonly [name: string, init: unknown, tick?: unknown];

/** Wrong JS types and nullish values: each must be refused `malformed`. */
const malformedRows: readonly Row[] = [
  ["init null", null],
  ["init undefined", undefined],
  ["init a number", 5],
  ["init a string", "ship"],
  ["init an array", []],
  ["position null", init({ position: null })],
  ["position undefined", init({ position: undefined })],
  ["position a number", init({ position: 5 })],
  ["position x a string", init({ position: { x: "1", y: 0, z: 0 } })],
  ["position y missing", init({ position: { x: 0, z: 0 } })],
  ["position z null", init({ position: { x: 0, y: 0, z: null } })],
  ["orientation null", init({ orientation: null })],
  ["orientation undefined", init({ orientation: undefined })],
  ["orientation a number", init({ orientation: 1 })],
  ["orientation w missing", init({ orientation: { x: 0, y: 0, z: 0 } })],
  [
    "orientation w a string",
    init({ orientation: { w: "1", x: 0, y: 0, z: 0 } }),
  ],
  ["orientation z undefined", init({ orientation: { w: 1, x: 0, y: 0 } })],
  ["specKey a number", init({ specKey: 5 })],
  ["specKey null", init({ specKey: null })],
  ["specKey undefined", init({ specKey: undefined })],
  ["kind a number", init({ kind: 1 })],
  ["kind null", init({ kind: null })],
  ["scanClass a number", init({ scanClass: 1 })],
  ["scanClass null", init({ scanClass: null })],
  ["radius a string", init({ radius: "50" })],
  ["radius null", init({ radius: null })],
  ["radius undefined", init({ radius: undefined })],
  ["speed a string", init({ speed: "10" })],
  ["speed null", init({ speed: null })],
  ["ownerId a string", init({ ownerId: "101" })],
  ["ownerId null", init({ ownerId: null })],
  ["cargo a string", init({ cargo: "3" })],
  ["cargo null", init({ cargo: null })],
  ["bounty a string", init({ bounty: "50" })],
  ["bounty null", init({ bounty: null })],
  ["velocity a number", init({ velocity: 5 })],
  ["velocity null", init({ velocity: null })],
  ["velocity an array", init({ velocity: [1, 2, 3] })],
  ["velocity x a string", init({ velocity: { x: "1", y: 0, z: 0 } })],
  ["velocity z missing", init({ velocity: { x: 0, y: 0 } })],
  ["ai a number", init({ ai: 5 })],
  ["ai a string", init({ ai: "test-pilot" })],
  ["ai an array", init({ ai: [] })],
  ["ai.params null", init({ ai: aiOf({ params: null }) })],
  ["ai.params undefined", init({ ai: aiOf({ params: undefined }) })],
  ["ai.params an array", init({ ai: aiOf({ params: [] }) })],
  ["ai.params a number", init({ ai: aiOf({ params: 1 }) })],
  ["ai.aiKey a number", init({ ai: aiOf({ aiKey: 5 }) })],
  ["ai.aiKey undefined", init({ ai: aiOf({ aiKey: undefined }) })],
  ["ai.wakeTick a string", init({ ai: aiOf({ wakeTick: "0" }) })],
  [
    "ai.nextThinkTick undefined",
    init({ ai: aiOf({ nextThinkTick: undefined }) }),
  ],
  ["tick a string", init(), "0"],
  ["tick null", init(), null],
  ["tick undefined", init(), undefined],
  ["tick an object", init(), {}],
  // Malformed wins over a domain violation in another field.
  ["radius 0 with position null", init({ radius: 0, position: null })],
  ["tick -1 with specKey null", init({ specKey: null }), -1],
  [
    "unknown aiKey with params null",
    init({ ai: aiOf({ aiKey: "x", params: null }) }),
  ],
];

/** The rows with the tick made explicit: absent means tick 0, `undefined` is kept. */
const malformedCases: readonly (readonly [string, unknown, unknown])[] =
  malformedRows.map(([name, value, ...rest]) => [
    name,
    value,
    rest.length > 0 ? rest[0] : 0,
  ]);

/** Right types, outside the shared serialised domain: the old reasons stay. */
const domainRows: readonly [string, unknown, unknown, "outOfDomain" | "ai"][] =
  [
    ["tick -1", init(), -1, "outOfDomain"],
    ["tick 2 ** 32", init(), 2 ** 32, "outOfDomain"],
    ["tick NaN", init(), Number.NaN, "outOfDomain"],
    ["radius 0", init({ radius: 0 }), 0, "outOfDomain"],
    ["radius NaN", init({ radius: Number.NaN }), 0, "outOfDomain"],
    ["specKey empty", init({ specKey: "" }), 0, "outOfDomain"],
    ["kind unknown", init({ kind: "constructor" }), 0, "outOfDomain"],
    ["scanClass unknown", init({ scanClass: "__proto__" }), 0, "outOfDomain"],
    [
      "position NaN",
      init({ position: vec(Number.NaN, 0, 0) }),
      0,
      "outOfDomain",
    ],
    ["speed negative", init({ speed: -1 }), 0, "outOfDomain"],
    ["ownerId 1.5", init({ ownerId: 1.5 }), 0, "outOfDomain"],
    ["cargo 1.5", init({ cargo: 1.5 }), 0, "outOfDomain"],
    ["cargo -1", init({ cargo: -1 }), 0, "outOfDomain"],
    ["cargo 201", init({ cargo: 201 }), 0, "outOfDomain"],
    ["bounty 65536", init({ bounty: 65536 }), 0, "outOfDomain"],
    ["bounty -1", init({ bounty: -1 }), 0, "outOfDomain"],
    ["bounty 1.5", init({ bounty: 1.5 }), 0, "outOfDomain"],
    ["bounty NaN", init({ bounty: Number.NaN }), 0, "outOfDomain"],
    ["cargo NaN", init({ cargo: Number.NaN }), 0, "outOfDomain"],
    [
      "cargo Infinity",
      init({ cargo: Number.POSITIVE_INFINITY }),
      0,
      "outOfDomain",
    ],
    [
      "velocity x NaN",
      init({ velocity: vec(Number.NaN, 0, 0) }),
      0,
      "outOfDomain",
    ],
    [
      "velocity y Infinity",
      init({ velocity: vec(0, Number.POSITIVE_INFINITY, 0) }),
      0,
      "outOfDomain",
    ],
    [
      "velocity z 1e4 + 1",
      init({ velocity: vec(0, 0, 1e4 + 1) }),
      0,
      "outOfDomain",
    ],
    [
      "velocity x -1e4 - 1",
      init({ velocity: vec(-1e4 - 1, 0, 0) }),
      0,
      "outOfDomain",
    ],
    ["unknown aiKey", init({ ai: aiOf({ aiKey: "trader" }) }), 0, "ai"],
    [
      "prototype-named param key",
      init({ ai: aiOf({ params: JSON.parse('{"__proto__": 1}') as object }) }),
      0,
      "ai",
    ],
    ["wakeTick -1", init({ ai: aiOf({ wakeTick: -1 }) }), 0, "ai"],
  ];

function snapshot(world: World) {
  return {
    nextId: world.store.nextId,
    live: world.store.live.length,
    stream: world.rng.s,
  };
}

/** Refuse `init` and prove nothing moved and the next spawn takes the old id. */
function expectRefusal(
  world: World,
  value: unknown,
  tick: unknown,
  reason: string,
): void {
  const before = snapshot(world);
  let result: ReturnType<typeof spawnEntity> | undefined;
  expect(() => {
    result = spawnEntity(world, value as SpawnInit, tick as number);
  }).not.toThrow();
  expect(result).toEqual({ ok: false, reason });
  expect(snapshot(world)).toEqual(before);
  const next = spawnEntity(world, init(), 0);
  expect(next.ok && next.entity.id).toBe(before.nextId);
}

describe("spawnEntity refuses malformed input (FOUND-16)", () => {
  it("lists malformed in the closed refusal vocabulary", () => {
    expect(SPAWN_REFUSALS).toContain("malformed");
  });

  it.each(malformedCases)(
    "%s is malformed: no throw, counter, live array and stream unchanged",
    (_name, value, tick) => {
      expectRefusal(createWorld(1), value, tick, "malformed");
    },
  );

  it.each(domainRows)(
    "right types, %s keeps its domain reason",
    (_name, value, tick, reason) => {
      expectRefusal(createWorld(1), value, tick, reason);
    },
  );

  it("every malformed row in a row leaves a world with live entities untouched", () => {
    const world = createWorld(1);
    for (let i = 0; i < 3; i += 1) spawnEntity(world, init(), 0);
    const before = snapshot(world);
    expect(before.nextId).toBe(104);
    for (const [, value, tick] of malformedCases) {
      expect(spawnEntity(world, value as SpawnInit, tick as number)).toEqual({
        ok: false,
        reason: "malformed",
      });
    }
    expect(snapshot(world)).toEqual(before);
  });

  it("malformed wins over a spent counter and over a full store", () => {
    const full = createWorld(1);
    for (let i = 0; i < MAX_ENTITIES; i += 1) spawnEntity(full, init(), 0);
    const spent: World = {
      ...createWorld(1),
      store: createEntityStore({ nextId: 2 ** 32, entities: [] }),
    };
    for (const world of [full, spent]) {
      const before = snapshot(world);
      expect(spawnEntity(world, init({ position: null }), 0)).toEqual({
        ok: false,
        reason: "malformed",
      });
      expect(snapshot(world)).toEqual(before);
    }
  });

  it("a well-formed init still spawns, with and without an AI", () => {
    const world = createWorld(1);
    const plain = spawnEntity(world, init(), 0);
    const piloted = spawnEntity(world, init({ ai: aiOf() }), 0);
    const nulled = spawnEntity(world, init({ ai: null }), 0);
    expect(plain.ok && plain.entity.id).toBe(101);
    expect(piloted.ok && piloted.entity.ai?.aiKey).toBe("test-pilot");
    expect(nulled.ok && nulled.entity.ai).toBeNull();
  });

  it("a cargo of 0 or 200 spawns and is stored; an absent cargo is 0", () => {
    const world = createWorld(1);
    const none = spawnEntity(world, init(), 0);
    const zero = spawnEntity(world, init({ cargo: 0 }), 0);
    const full = spawnEntity(world, init({ cargo: 200 }), 0);
    expect(none.ok && none.entity.cargo).toBe(0);
    expect(zero.ok && zero.entity.cargo).toBe(0);
    expect(full.ok && full.entity.cargo).toBe(200);
  });

  it("a bounty of 0, 7 or 65535 spawns and is stored; an absent bounty is 0", () => {
    const world = createWorld(1);
    const none = spawnEntity(world, init(), 0);
    const zero = spawnEntity(world, init({ bounty: 0 }), 0);
    const seven = spawnEntity(world, init({ bounty: 7 }), 0);
    const full = spawnEntity(world, init({ bounty: 65535 }), 0);
    expect(none.ok && none.entity.bounty).toBe(0);
    expect(zero.ok && zero.entity.bounty).toBe(0);
    expect(seven.ok && seven.entity.bounty).toBe(7);
    expect(full.ok && full.entity.bounty).toBe(65535);
  });

  it("an absent velocity spawns zero; the bound itself spawns and is stored", () => {
    const world = createWorld(1);
    const none = spawnEntity(world, init(), 0);
    const edge = spawnEntity(world, init({ velocity: vec(1e4, -1e4, 0) }), 0);
    expect(none.ok && none.entity.velocity).toEqual(vec(0, 0, 0));
    expect(edge.ok && edge.entity.velocity).toEqual(vec(1e4, -1e4, 0));
  });

  it("the 257th live spawn is still storeFull, not malformed", () => {
    const world = createWorld(1);
    for (let i = 0; i < MAX_ENTITIES; i += 1) spawnEntity(world, init(), 0);
    const before = snapshot(world);
    expect(spawnEntity(world, init(), 0)).toEqual({
      ok: false,
      reason: "storeFull",
    });
    expect(snapshot(world)).toEqual(before);
  });
});

describe("the v6 SpawnInit members (FOUND-21)", () => {
  it.each([
    ["a string", "61"],
    ["null", null],
    ["an object", {}],
  ] as const)(
    "should refuse a temperature that is %s as malformed",
    (_name, temperature) => {
      expectRefusal(createWorld(1), init({ temperature }), 0, "malformed");
    },
  );

  it.each([
    ["NaN", Number.NaN],
    ["Infinity", Number.POSITIVE_INFINITY],
    ["-1", -1],
    ["above MAX_SHIP_TEMPERATURE", MAX_SHIP_TEMPERATURE * 2],
  ] as const)(
    "should refuse a temperature of %s as outOfDomain",
    (_name, temperature) => {
      expectRefusal(createWorld(1), init({ temperature }), 0, "outOfDomain");
    },
  );

  it("should spawn at 60 without a temperature and store the bounds as given", () => {
    const world = createWorld(1);
    const none = spawnEntity(world, init(), 0);
    const zero = spawnEntity(world, init({ temperature: 0 }), 0);
    const top = spawnEntity(
      world,
      init({ temperature: MAX_SHIP_TEMPERATURE }),
      0,
    );
    expect(none.ok && none.entity.temperature).toBe(60);
    expect(zero.ok && zero.entity.temperature).toBe(0);
    expect(top.ok && top.entity.temperature).toBe(MAX_SHIP_TEMPERATURE);
  });
});

describe("the heatInsulation SpawnInit member (FOUND-21, D-14)", () => {
  it.each([
    ["a string", "6"],
    ["null", null],
    ["an object", {}],
  ] as const)(
    "should refuse a heat insulation that is %s as malformed",
    (_name, heatInsulation) => {
      expectRefusal(createWorld(1), init({ heatInsulation }), 0, "malformed");
    },
  );

  it.each([
    ["NaN", Number.NaN],
    ["Infinity", Number.POSITIVE_INFINITY],
    ["0.1, below MIN_HEAT_INSULATION", 0.1],
    ["2e7, above MAX_HEAT_INSULATION", 2e7],
  ] as const)(
    "should refuse a heat insulation of %s as outOfDomain",
    (_name, heatInsulation) => {
      expectRefusal(createWorld(1), init({ heatInsulation }), 0, "outOfDomain");
    },
  );

  it("should spawn at 1 without a heat insulation and store the bounds as given", () => {
    const world = createWorld(1);
    const none = spawnEntity(world, init(), 0);
    const low = spawnEntity(
      world,
      init({ heatInsulation: MIN_HEAT_INSULATION }),
      0,
    );
    const high = spawnEntity(
      world,
      init({ heatInsulation: MAX_HEAT_INSULATION }),
      0,
    );
    expect(none.ok && none.entity.heatInsulation).toBe(1);
    expect(low.ok && low.entity.heatInsulation).toBe(0.125);
    expect(high.ok && high.entity.heatInsulation).toBe(1e7);
  });
});

describe("the abandoned-ship SpawnInit members (FOUND-21)", () => {
  it.each([
    ["hulk a number", { hulk: 1 }],
    ["hulk null", { hulk: null }],
    ["selfDestructTick a string", { hulk: true, selfDestructTick: "1200" }],
    ["selfDestructTick null", { hulk: true, selfDestructTick: null }],
    ["escapePodsLaunched a string", { escapePodsLaunched: "1" }],
    ["escapePodsLaunched null", { escapePodsLaunched: null }],
  ] as const)("should refuse %s as malformed", (_name, overrides) => {
    expectRefusal(createWorld(1), init(overrides), 0, "malformed");
  });

  it.each([
    ["escapePodsLaunched -1", { escapePodsLaunched: -1 }],
    ["escapePodsLaunched 0.5", { escapePodsLaunched: 0.5 }],
    [
      "escapePodsLaunched over MAX_ESCAPE_PODS",
      { escapePodsLaunched: MAX_ESCAPE_PODS + 1 },
    ],
    ["selfDestructTick -1", { hulk: true, selfDestructTick: -1 }],
    ["selfDestructTick 1.5", { hulk: true, selfDestructTick: 1.5 }],
    [
      "selfDestructTick over MAX_UINT32",
      { hulk: true, selfDestructTick: MAX_UINT32 + 1 },
    ],
    ["selfDestructTick without a hulk", { selfDestructTick: 1200 }],
    [
      "selfDestructTick with hulk false",
      { hulk: false, selfDestructTick: 1200 },
    ],
  ] as const)("should refuse %s as outOfDomain", (_name, overrides) => {
    expectRefusal(createWorld(1), init(overrides), 0, "outOfDomain");
  });

  it("should spawn pristine without the members and store the bounds as given", () => {
    // Arrange
    const world = createWorld(1);

    // Act
    const none = spawnEntity(world, init(), 0);
    const abandoned = spawnEntity(
      world,
      init({
        hulk: true,
        selfDestructTick: MAX_UINT32,
        escapePodsLaunched: MAX_ESCAPE_PODS,
      }),
      0,
    );

    // Assert
    expect(none.ok && none.entity.hulk).toBe(false);
    expect(none.ok && "selfDestructTick" in none.entity).toBe(false);
    expect(none.ok && none.entity.escapePodsLaunched).toBe(0);
    expect(abandoned.ok && abandoned.entity.hulk).toBe(true);
    expect(abandoned.ok && abandoned.entity.selfDestructTick).toBe(MAX_UINT32);
    expect(abandoned.ok && abandoned.entity.escapePodsLaunched).toBe(
      MAX_ESCAPE_PODS,
    );
  });
});

describe("the missiles SpawnInit member (FOUND-23, D-10)", () => {
  /** A load of `count` standard missiles. */
  const load = (count: number): string[] =>
    Array.from({ length: count }, () => "EQ_MISSILE");

  /** `["EQ_MISSILE", <hole>, "EQ_MISSILE"]`. */
  const withHole = (): string[] => {
    const sparse = new Array<string>(3);
    sparse[0] = "EQ_MISSILE";
    sparse[2] = "EQ_MISSILE";
    return sparse;
  };

  it.each([
    ["a count", 3],
    ["null", null],
    ["a string", "EQ_MISSILE"],
    ["an object", { 0: "EQ_MISSILE", length: 1 }],
    ["an array with a hole", withHole()],
  ] as const)(
    "should refuse a load that is %s as malformed",
    (_name, value) => {
      expectRefusal(createWorld(1), init({ missiles: value }), 0, "malformed");
    },
  );

  it.each([
    ["one entry over MAX_ENTITY_MISSILES", load(MAX_ENTITY_MISSILES + 1)],
    ["the key EQ_MINE", ["EQ_MINE"]],
    ["an unknown key after a known one", ["EQ_MISSILE", "EQ_QC_MINE"]],
    ["a lower-case key", ["eq_missile"]],
    ["an entry that is a number", [1]],
    ["an entry that is null", [null]],
    ["an entry that is undefined", [undefined]],
  ] as const)("should refuse a load with %s as outOfDomain", (_name, value) => {
    expectRefusal(createWorld(1), init({ missiles: value }), 0, "outOfDomain");
  });

  it("should spawn with no missile without the member, and keep a load of 32 in its order", () => {
    // Arrange
    const world = createWorld(1);
    const full = [...load(MAX_ENTITY_MISSILES - 1), "EQ_HARDENED_MISSILE"];

    // Act
    const none = spawnEntity(world, init(), 0);
    const empty = spawnEntity(world, init({ missiles: [] }), 0);
    const loaded = spawnEntity(world, init({ missiles: full }), 0);

    // Assert
    expect(MAX_ENTITY_MISSILES).toBe(32);
    expect(none.ok && none.entity.missiles).toEqual([]);
    expect(empty.ok && empty.entity.missiles).toEqual([]);
    expect(loaded.ok && loaded.entity.missiles).toEqual(full);
  });
});

describe("the nextMissileTick and hasEcm SpawnInit members (FOUND-23, D-09)", () => {
  it.each([
    ["nextMissileTick a string", { nextMissileTick: "4800" }],
    ["nextMissileTick null", { nextMissileTick: null }],
    ["nextMissileTick a boolean", { nextMissileTick: true }],
    ["hasEcm a number", { hasEcm: 1 }],
    ["hasEcm null", { hasEcm: null }],
    ["hasEcm a string", { hasEcm: "true" }],
  ] as const)("should refuse %s as malformed", (_name, overrides) => {
    expectRefusal(createWorld(1), init(overrides), 0, "malformed");
  });

  it.each([
    ["nextMissileTick -1", { nextMissileTick: -1 }],
    ["nextMissileTick 1.5", { nextMissileTick: 1.5 }],
    ["nextMissileTick 2^32", { nextMissileTick: MAX_UINT32 + 1 }],
    ["nextMissileTick NaN", { nextMissileTick: Number.NaN }],
    ["nextMissileTick Infinity", { nextMissileTick: Infinity }],
  ] as const)("should refuse %s as outOfDomain", (_name, overrides) => {
    expectRefusal(createWorld(1), init(overrides), 0, "outOfDomain");
  });

  it("should spawn with tick 0 and no E.C.M. without the members, and store the bounds as given", () => {
    // Arrange
    const world = createWorld(1);

    // Act
    const none = spawnEntity(world, init(), 0);
    const first = spawnEntity(
      world,
      init({ nextMissileTick: 0, hasEcm: false }),
      0,
    );
    const last = spawnEntity(
      world,
      init({ nextMissileTick: MAX_UINT32, hasEcm: true }),
      0,
    );

    // Assert
    expect(
      none.ok && [none.entity.nextMissileTick, none.entity.hasEcm],
    ).toEqual([0, false]);
    expect(
      first.ok && [first.entity.nextMissileTick, first.entity.hasEcm],
    ).toEqual([0, false]);
    expect(
      last.ok && [last.entity.nextMissileTick, last.entity.hasEcm],
    ).toEqual([MAX_UINT32, true]);
  });
});

describe("the crew SpawnInit member (FOUND-21)", () => {
  const CREW = {
    seed: [12, 200, 7, 0, 255, 99],
    originSystem: 7,
    legalStatus: 64,
    insuranceCredits: 250,
  };

  it.each([
    ["a string", "crew"],
    ["a number", 7],
    ["an array", [1, 2, 3]],
    ["a seed that is not an array", { ...CREW, seed: "123456" }],
    ["a seed byte that is a string", { ...CREW, seed: [1, 2, "3", 4, 5, 6] }],
    ["a seed with a hole", { ...CREW, seed: seedWithHole() }],
    ["a legal status that is a string", { ...CREW, legalStatus: "64" }],
    ["a missing insurance", { ...CREW, insuranceCredits: undefined }],
  ] as const)("should refuse a crew that is %s as malformed", (_name, crew) => {
    expectRefusal(createWorld(1), init({ crew }), 0, "malformed");
  });

  it.each([
    ["five seed bytes", { ...CREW, seed: [1, 2, 3, 4, 5] }],
    ["a seed byte of 256", { ...CREW, seed: [1, 2, 256, 4, 5, 6] }],
    ["a seed byte of 1.5", { ...CREW, seed: [1, 2, 1.5, 4, 5, 6] }],
    ["an origin system of 256", { ...CREW, originSystem: 256 }],
    ["a legal status past its bound", { ...CREW, legalStatus: 65536 }],
    ["a NaN insurance", { ...CREW, insuranceCredits: Number.NaN }],
    ["an extra key", { ...CREW, name: "Ronald" }],
  ] as const)("should refuse a crew with %s as outOfDomain", (_name, crew) => {
    expectRefusal(createWorld(1), init({ crew }), 0, "outOfDomain");
  });

  it("should spawn without crew as null and store a copy of a valid crew", () => {
    const world = createWorld(1);
    const none = spawnEntity(world, init(), 0);
    const explicit = spawnEntity(world, init({ crew: null }), 0);
    const crewed = spawnEntity(world, init({ crew: CREW }), 0);
    expect(none.ok && none.entity.crew).toBeNull();
    expect(explicit.ok && explicit.entity.crew).toBeNull();
    expect(crewed.ok && crewed.entity.crew).toEqual(CREW);
    expect(crewed.ok && crewed.entity.crew?.seed).not.toBe(CREW.seed);
  });
});

describe("the v5 SpawnInit members (FOUND-20)", () => {
  it.each(V5_SCALARS.map((field) => [field.key, field] as const))(
    "%s: wrong types are malformed, out-of-bound values outOfDomain, bounds spawn",
    (key, field) => {
      for (const bad of field.wrongType) {
        const world = createWorld(1);
        expect(
          spawnEntity(world, init({ [key]: bad }), 0),
          String(bad),
        ).toEqual({ ok: false, reason: "malformed" });
        expect(world.store.nextId).toBe(101);
      }
      for (const bad of field.outOfBound) {
        const world = createWorld(1);
        expect(
          spawnEntity(world, init({ [key]: bad }), 0),
          String(bad),
        ).toEqual({ ok: false, reason: "outOfDomain" });
        expect(world.store.nextId).toBe(101);
      }
      for (const good of field.accepted) {
        const world = createWorld(1);
        const result = spawnEntity(world, init({ [key]: good }), 0);
        expect(
          result.ok &&
            (result.entity as unknown as Record<string, unknown>)[key],
        ).toBe(good);
      }
      const world = createWorld(1);
      const none = spawnEntity(world, init(), 0);
      expect(
        none.ok && (none.entity as unknown as Record<string, unknown>)[key],
      ).toBe(field.pristine);
    },
  );

  const ALL_NULL = { fore: null, aft: null, port: null, starboard: null };

  it.each([
    ["hasInjectors a number", { hasInjectors: 1 }, "malformed"],
    ["hasInjectors null", { hasInjectors: null }, "malformed"],
    ["fuelAccumulator a string", { fuelAccumulator: "1" }, "malformed"],
    ["fuelAccumulator null", { fuelAccumulator: null }, "malformed"],
    ["weaponTypes a number", { weaponTypes: 5 }, "malformed"],
    ["weaponTypes null", { weaponTypes: null }, "malformed"],
    [
      "weaponTypes a facing missing",
      { weaponTypes: { fore: null } },
      "malformed",
    ],
    [
      "weaponTypes a facing a number",
      { weaponTypes: { ...ALL_NULL, aft: 7 } },
      "malformed",
    ],
    ["fuelAccumulator 1.000001", { fuelAccumulator: 1.000001 }, "outOfDomain"],
    [
      "fuelAccumulator -0.000001",
      { fuelAccumulator: -0.000001 },
      "outOfDomain",
    ],
    ["fuelAccumulator NaN", { fuelAccumulator: Number.NaN }, "outOfDomain"],
    [
      "fuelAccumulator Infinity",
      { fuelAccumulator: Number.POSITIVE_INFINITY },
      "outOfDomain",
    ],
    [
      "weaponTypes lower case",
      { weaponTypes: { ...ALL_NULL, fore: "eq_weapon_beam" } },
      "outOfDomain",
    ],
    [
      "weaponTypes 33 characters",
      { weaponTypes: { ...ALL_NULL, port: `EQ_WEAPON_${"A".repeat(23)}` } },
      "outOfDomain",
    ],
    [
      "weaponTypes a prototype name",
      { weaponTypes: { ...ALL_NULL, aft: "__proto__" } },
      "outOfDomain",
    ],
  ] as const)("%s is refused %s", (_name, overrides, reason) => {
    const world = createWorld(1);
    expect(spawnEntity(world, init(overrides), 0)).toEqual({
      ok: false,
      reason,
    });
    expect(world.store.nextId).toBe(101);
  });

  it("injectors, a fuel accumulator, per-facing weapon types and a fine mark spawn and are stored by copy", () => {
    const world = createWorld(1);
    const weaponTypes = { ...ALL_NULL, aft: "EQ_WEAPON_NONE" };
    const result = spawnEntity(
      world,
      init({
        hasInjectors: true,
        fuelAccumulator: 0.5,
        weaponTypes,
        markedForFines: true,
      }),
      0,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.entity.hasInjectors).toBe(true);
    expect(result.entity.fuelAccumulator).toBe(0.5);
    expect(result.entity.weaponTypes).toEqual(weaponTypes);
    expect(result.entity.weaponTypes).not.toBe(weaponTypes);
    expect(result.entity.markedForFines).toBe(true);
    const plain = spawnEntity(world, init(), 0);
    // Oolite's 1.0 for every ship (`ShipEntity.m:557`), injectors or not (D-07).
    expect(plain.ok && plain.entity.hasInjectors).toBe(false);
    expect(plain.ok && plain.entity.fuelAccumulator).toBe(1);
    expect(plain.ok && plain.entity.weaponTypes).toEqual(ALL_NULL);
    expect(plain.ok && plain.entity.markedForFines).toBe(false);
    expect(plain.ok && plain.entity.weapon).toEqual({
      temperature: 0,
      lastShotTick: 0,
      missedShots: 0,
      aftTemperature: 0,
      portTemperature: 0,
      starboardTemperature: 0,
      loadedFacing: "fore",
    });
  });
});

/** Six seed slots with index 1 left as a hole: `[12, <hole>, 7, 0, 255, 99]`. */
function seedWithHole(): number[] {
  const seed = new Array<number>(6);
  seed[0] = 12;
  seed[2] = 7;
  seed[3] = 0;
  seed[4] = 255;
  seed[5] = 99;
  return seed;
}
