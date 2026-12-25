// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The priority-AI state shape (FOUND-20, plan 21-07): the `"priority"` key is
 * registered inert, its `params` key list is pinned under the snapshot limits,
 * and the largest shape of every key round-trips through the v5 snapshot, so
 * Phase 23's state needs no second bump (pitfall C2).
 *
 * The test imports both sides: `src/sim/ai` may not import `world/limits` (the
 * AI lint zone), so the cross-check between `PRIORITY_PARAM_KEYS` and the
 * limits lives here. Expected values come from the rules in `limits.ts`, never
 * from running the code under test.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  PRIORITY_PARAM_KEYS,
  PRIORITY_PARAM_SOURCES,
  PRIORITY_TABLES,
  createPriorityAi,
  priorityAi,
  priorityOnEvent,
} from "../../../src/sim/ai/priority.js";
import type { PriorityParamKey } from "../../../src/sim/ai/priority.js";
import {
  PARAM_ARRAY_LENGTH,
  PARAM_NUMBER_MAGNITUDE,
  PARAM_STRING_LENGTH,
  ecmDueTick,
  launchAdjust,
  readSlot,
  readState,
  setEcmDueTick,
  setLaunchAdjust,
  writeEntry,
  writeSlot,
  writeState,
} from "../../../src/sim/ai/priority/state.js";
import { AI_REGISTRY } from "../../../src/sim/ai/registry.js";
import { AI_EVENT_NAMES, AI_KEYS } from "../../../src/sim/ai/types.js";
import type {
  AiComponent,
  AiContext,
  AiEvent,
  AiEventName,
  ParamValue,
} from "../../../src/sim/ai/types.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import { identity, vec } from "../../../src/sim/math.js";
import { MAX_AI_TICK } from "../../../src/sim/ai/time.js";
import { createShipControl } from "../../../src/sim/world/control-impl.js";
import { createWorldView } from "../../../src/sim/world/view-impl.js";
import {
  MAX_AI_PARAMS_KEYS,
  MAX_ENTITY_MAGNITUDE,
  MAX_SNAPSHOT_PARAM_LENGTH,
  MAX_SNAPSHOT_STRING_LENGTH,
} from "../../../src/sim/world/limits.js";
import { sanitizeEntity } from "../../../src/sim/world/sanitize.js";
import { hashWorld } from "../../../src/sim/world/serialize.js";
import {
  parseWorldSnapshot,
  restoreWorld,
  snapshotWorld,
} from "../../../src/sim/world/snapshot.js";
import {
  commitWorld,
  createWorld,
  spawnEntity,
} from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { laveFixture } from "../../helpers/lave.js";

const { layout } = laveFixture();

/**
 * The packed list holds at most 31 keys, one spare under the snapshot bound of
 * 32 (`MAX_AI_PARAMS_KEYS`, unchanged). Phase 23 D-24 set the budget at 30
 * keys; plan 34-06 revises it to 31 with the key `msl`, recorded in the
 * PROJECT.md Key Decisions row "World snapshot version 7: the one v2.6 field
 * set, pristine-omit hashing".
 */
const MAX_PRIORITY_PARAM_KEYS = MAX_AI_PARAMS_KEYS - 1;

// ---------------------------------------------------------------------------
// The key list

describe("PRIORITY_PARAM_KEYS", () => {
  it("is frozen and holds no duplicate", () => {
    expect(Object.isFrozen(PRIORITY_PARAM_KEYS)).toBe(true);
    expect(new Set(PRIORITY_PARAM_KEYS).size).toBe(PRIORITY_PARAM_KEYS.length);
  });

  it("holds at most 31 keys, 1 spare under MAX_AI_PARAMS_KEYS (D-24, revised by plan 34-06)", () => {
    expect(MAX_PRIORITY_PARAM_KEYS).toBe(31);
    expect(PRIORITY_PARAM_KEYS.length).toBeLessThanOrEqual(
      MAX_PRIORITY_PARAM_KEYS,
    );
    expect(PRIORITY_PARAM_KEYS.length).toBeLessThanOrEqual(MAX_AI_PARAMS_KEYS);
  });

  it("is exactly D-24's packing by lifetime, with no alert slot (the view derives alertCondition)", () => {
    expect([...PRIORITY_PARAM_KEYS]).toEqual([
      "tree",
      "beh",
      "hs",
      "fire",
      "tgt",
      "def",
      "stn",
      "pln",
      "dock",
      "wpgen",
      "wp",
      "wpi",
      "wpcur",
      "lead",
      "cd",
      "comm",
      "crp",
      "ws",
      "dist",
      "icpt",
      "refs",
      "lurk",
      "cscd",
      "gp",
      "ff",
      "prole",
      "__cache",
      "__ltcache",
      "scan",
      "timers",
      "msl",
    ]);
    expect(PRIORITY_PARAM_KEYS as readonly string[]).not.toContain("alert");
  });

  it("bounds the stored defense targets by MAX_DEFENSE_TARGETS, not by a stale count", () => {
    expect(PRIORITY_PARAM_SOURCES.def.oolite).toContain("MAX_DEFENSE_TARGETS");
    expect(PRIORITY_PARAM_SOURCES.def.oolite).not.toContain("at most 8 ids");
  });

  it("mirrors the v5 params bounds the AI zone may not import", () => {
    expect(PARAM_NUMBER_MAGNITUDE).toBe(MAX_ENTITY_MAGNITUDE);
    expect(PARAM_ARRAY_LENGTH).toBe(MAX_SNAPSHOT_PARAM_LENGTH);
    expect(PARAM_STRING_LENGTH).toBe(MAX_SNAPSHOT_STRING_LENGTH);
  });

  it("is not vacuous: it covers the state Phase 23 needs", () => {
    // The Oolite cargo-demand values (the `oolite_intership` record the
    // priority AI writes at run time) have a home (hand-off from plan 21-03).
    for (const key of ["tree", "beh", "hs", "cd", "dist", "ws"]) {
      expect(PRIORITY_PARAM_KEYS as readonly string[]).toContain(key);
    }
    expect(PRIORITY_PARAM_KEYS.length).toBeGreaterThanOrEqual(20);
  });

  it("documents every key with its Oolite source, and nothing else", () => {
    const documented = Object.keys(PRIORITY_PARAM_SOURCES).sort();
    expect(documented).toEqual([...PRIORITY_PARAM_KEYS].sort());
    for (const key of PRIORITY_PARAM_KEYS) {
      const entry = PRIORITY_PARAM_SOURCES[key];
      expect(entry.oolite.trim().length, key).toBeGreaterThanOrEqual(10);
    }
  });

  it("keeps every key a legal params key (non-empty, within the string limit)", () => {
    for (const key of PRIORITY_PARAM_KEYS) {
      expect(key.length).toBeGreaterThan(0);
      expect(key.length).toBeLessThanOrEqual(MAX_SNAPSHOT_STRING_LENGTH);
      expect(["__proto__", "constructor", "prototype"]).not.toContain(key);
    }
  });
});

// ---------------------------------------------------------------------------
// The registered module

describe("the priority AI module", () => {
  it("is a registered AI key whose module has its think and its onEvent entry (plan 23-05)", () => {
    expect(AI_KEYS).toEqual(["test-pilot", "flight-script", "priority"]);
    expect(AI_REGISTRY.priority).toBe(priorityAi);
    expect(typeof AI_REGISTRY.priority.think).toBe("function");
    expect(typeof AI_REGISTRY.priority.onEvent).toBe("function");
    expect(Object.isFrozen(AI_REGISTRY.priority)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// The event vocabulary

/** The 23 names before plan 21-07, in their order: never renamed or reordered. */
const PREVIOUS_EVENT_NAMES = [
  "shipAttacked",
  "shipAttackedOther",
  "shipAttackedWithMissile",
  "shipBeingAttackedUnsuccessfully",
  "shipTargetLost",
  "shipTargetDestroyed",
  "shipKilledOther",
  "shipFiredMissile",
  "cascadeWeaponDetected",
  "shipAchievedDesiredRange",
  "shipCloseContact",
  "shipLaunchedEscapePod",
  "shipScoopedOther",
  "shipWasScooped",
  "shipDockedWithStation",
  "shipLaunchedFromStation",
  "shipEnteredPlanetaryVicinity",
  "shipEnteredStationAegis",
  "offenceCommittedNearby",
  "distressMessageReceived",
  "helpRequestReceived",
  "shipNowFacingDestination",
  "shipAIFrustrated",
];

/** The 13 names plan 21-07 appends (the priority AI's handler names). */
const APPENDED_EVENT_NAMES = [
  "approachingPlanetSurface",
  "cargoDumpedNearby",
  "commsMessageReceived",
  "escortAccepted",
  "shipAcceptedEscort",
  "shipAttackerDistracted",
  "shipWillEnterWormhole",
  "wormholeSuggested",
  "playerWillEnterWitchspace",
  "shipWitchspaceBlocked",
  "stationWithdrewDockingClearance",
  "escortDock",
  "shipScoopedFuel",
];

/** The name plan 34-06 appends (FOUND-23): no handler and no post yet. */
const V26_EVENT_NAMES = ["shipHitByECM"];

describe("AI_EVENT_NAMES", () => {
  it("holds the 23 previous names in their order, then the 13 appended names, then shipHitByECM", () => {
    expect(PREVIOUS_EVENT_NAMES).toHaveLength(23);
    expect(APPENDED_EVENT_NAMES).toHaveLength(13);
    expect(AI_EVENT_NAMES).toHaveLength(37);
    expect([...AI_EVENT_NAMES]).toEqual([
      ...PREVIOUS_EVENT_NAMES,
      ...APPENDED_EVENT_NAMES,
      ...V26_EVENT_NAMES,
    ]);
    expect(new Set(AI_EVENT_NAMES).size).toBe(AI_EVENT_NAMES.length);
  });
});

// ---------------------------------------------------------------------------
// The largest shape round-trips (the tracer)

/**
 * The largest legal shape of `msl` (plan 34-06): the last uint32 tick and the
 * flag set. Its entries have a domain of their own, so the full-length array
 * of the other number lists would be a malformed tuple here.
 */
const LARGEST_MSL = [4294967295, 1];

/** The largest legal value of one key: the full length, the full string. */
function largestValue(key: PriorityParamKey, salt: number): ParamValue {
  if (key === "msl") return [...LARGEST_MSL];
  const { shape } = PRIORITY_PARAM_SOURCES[key];
  switch (shape) {
    case "id":
      return "x".repeat(MAX_SNAPSHOT_STRING_LENGTH - 1) + String(salt % 10);
    case "number":
      return MAX_ENTITY_MAGNITUDE - 0.5 - salt;
    case "flag":
      return salt % 2 === 0;
    case "numbers":
      return Array.from(
        { length: MAX_SNAPSHOT_PARAM_LENGTH },
        (_, i) => -MAX_ENTITY_MAGNITUDE + 0.25 + i * 1e9 + salt,
      );
    case "strings":
      return Array.from(
        { length: MAX_SNAPSHOT_PARAM_LENGTH },
        (_, i) =>
          String(i % 10).repeat(MAX_SNAPSHOT_STRING_LENGTH - 1) +
          String(salt % 10),
      );
  }
}

/** Every key of the list at its largest shape. */
function largestParams(): Record<string, ParamValue> {
  const params: Record<string, ParamValue> = {};
  PRIORITY_PARAM_KEYS.forEach((key, index) => {
    params[key] = largestValue(key, index);
  });
  return params;
}

function worldWithPriorityShip(params: Record<string, ParamValue>): World {
  const world = createWorld(0x2107);
  const ai: AiComponent = {
    aiKey: "priority",
    params,
    wakeTick: 5,
    nextThinkTick: 9,
  };
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey: "viper",
      scanClass: "CLASS_NEUTRAL",
      position: vec(100, -20, 30),
      orientation: identity(),
      radius: 35,
      speed: 12.5,
      ai,
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  commitWorld(world);
  return world;
}

describe("a v5 snapshot holding a priority AI at its largest shape", () => {
  it("builds the largest shape at the limits", () => {
    const params = largestParams();
    expect(Object.keys(params).length).toBe(PRIORITY_PARAM_KEYS.length);
    expect(params["msl"]).toEqual(LARGEST_MSL);
    const lengths = Object.entries(params)
      .filter(([key]) => key !== "msl")
      .map(([, value]) => value)
      .filter(Array.isArray);
    expect(lengths.length).toBeGreaterThan(0);
    for (const list of lengths) {
      expect(list.length).toBe(MAX_SNAPSHOT_PARAM_LENGTH);
    }
    const strings = Object.values(params).filter(
      (value) => typeof value === "string",
    );
    expect(strings.length).toBeGreaterThan(0);
    for (const text of strings) {
      expect(text.length).toBe(MAX_SNAPSHOT_STRING_LENGTH);
    }
  });

  it("spawns, snapshots, parses, restores and hashes identically", () => {
    const world = worldWithPriorityShip(largestParams());
    const snapshot = snapshotWorld(world);
    const text = JSON.stringify(snapshot);
    const parsed = parseWorldSnapshot(JSON.parse(text) as unknown);
    expect(parsed).toEqual(snapshot);

    const restored = restoreWorld(parsed);
    const player = initFlightState(layout);
    expect(hashWorld(player, restored)).toBe(hashWorld(player, world));
    const ai = restored.store.live[0]?.ai;
    expect(ai?.aiKey).toBe("priority");
    expect(ai?.params).toEqual(largestParams());
    // A second pass is stable too: the snapshot is a fixed point.
    expect(JSON.stringify(snapshotWorld(restored))).toBe(text);
  });

  it("refuses one key more than the limit, so the cap is the real one", () => {
    const params = largestParams();
    for (let extra = 0; Object.keys(params).length <= MAX_AI_PARAMS_KEYS;) {
      params[`extra${String(extra)}`] = 0;
      extra += 1;
    }
    const world = createWorld(1);
    const result = spawnEntity(
      world,
      {
        kind: "ship",
        specKey: "viper",
        scanClass: "CLASS_NEUTRAL",
        position: vec(0, 0, 0),
        orientation: identity(),
        radius: 35,
        speed: 0,
        ai: { aiKey: "priority", params, wakeTick: 0, nextThinkTick: 0 },
      },
      0,
    );
    expect(result.ok).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// The key msl (plan 34-06, FOUND-23, D-09)

/** A priority-built component that no accessor wrote to. */
function freshAi(): AiComponent {
  return createPriorityAi("trader", 0);
}

/** The world hash of a ship that flies `params`, as plain text. */
function hashOfShipWith(params: Record<string, ParamValue>): string {
  return hashWorld(initFlightState(layout), worldWithPriorityShip(params));
}

/** The params a ship has after the snapshot, the parser and the restore. */
function restoredParams(
  params: Record<string, ParamValue>,
): Record<string, ParamValue> {
  const restored = restoreWorld(
    parseWorldSnapshot(
      JSON.parse(
        JSON.stringify(snapshotWorld(worldWithPriorityShip(params))),
      ) as unknown,
    ),
  );
  const ai = restored.store.live[0]?.ai;
  if (ai === undefined || ai === null) throw new Error("no AI restored");
  return ai.params;
}

/** The AI of the one ship of `world`. */
function shipAi(world: World): AiComponent {
  const ai = world.store.live[0]?.ai;
  if (ai === undefined || ai === null) throw new Error("no AI ship");
  return ai;
}

/** Tuples the codec accepts (it checks the size of a number only) and the AI must not. */
const HOSTILE_MSL: readonly (readonly [string, readonly number[]])[] = [
  ["a tick that is no integer and a flag of 2", [-1.5, 2]],
  ["a flag of 2", [0, 2]],
  ["a tick one past the last uint32", [4294967296, 0]],
  ["a negative tick", [-1, 0]],
  ["a flag that is no integer", [0, 0.5]],
  ["one entry", [0]],
  ["three entries", [0, 1, 0]],
];

/** One write of an `msl` entry: any number as the tick, hostile ones included. */
const mslWrite = fc.oneof(
  fc.record({
    entry: fc.constant("tick" as const),
    value: fc.oneof(
      fc.constant(0),
      fc.nat(),
      fc.integer(),
      fc.double(),
      fc.constantFrom(4294967295, 4294967296),
    ),
  }),
  fc.record({ entry: fc.constant("flag" as const), value: fc.boolean() }),
);

describe("the msl key (plan 34-06, D-09)", () => {
  it("should be absent on a fresh AI, whose E.C.M. tick reads 0 and whose launch adjust reads false", () => {
    const ai = freshAi();

    expect(Object.hasOwn(ai.params, "msl")).toBe(false);
    expect(ecmDueTick(ai)).toBe(0);
    expect(launchAdjust(ai)).toBe(false);
  });

  it("should store [720, 0] when the E.C.M. tick is set to 720", () => {
    const ai = freshAi();

    setEcmDueTick(ai, 720);

    expect(ai.params["msl"]).toEqual([720, 0]);
    expect(ecmDueTick(ai)).toBe(720);
    expect(launchAdjust(ai)).toBe(false);
  });

  it("should store [0, 1] when the launch adjust is set on an AI without the key", () => {
    const ai = freshAi();

    setLaunchAdjust(ai, true);

    expect(ai.params["msl"]).toEqual([0, 1]);
    expect(launchAdjust(ai)).toBe(true);
    expect(ecmDueTick(ai)).toBe(0);
  });

  it("should keep the other entry when one of two set entries goes back to its default", () => {
    const ai = freshAi();
    setEcmDueTick(ai, 720);
    setLaunchAdjust(ai, true);

    setLaunchAdjust(ai, false);

    expect(ai.params["msl"]).toEqual([720, 0]);
  });

  it("should remove the key when both entries are back at their defaults", () => {
    const ai = freshAi();
    const before = JSON.stringify(ai.params);
    setEcmDueTick(ai, 720);
    setLaunchAdjust(ai, true);

    setLaunchAdjust(ai, false);
    setEcmDueTick(ai, 0);

    expect(Object.hasOwn(ai.params, "msl")).toBe(false);
    expect(JSON.stringify(ai.params)).toBe(before);
  });

  it("should leave the key absent when a default is written on an AI without it", () => {
    const ai = freshAi();
    const before = JSON.stringify(ai.params);

    setEcmDueTick(ai, 0);
    setLaunchAdjust(ai, false);

    expect(JSON.stringify(ai.params)).toBe(before);
  });

  it("should store nothing when writeSlot or writeState is given both defaults", () => {
    const ai = freshAi();
    const before = JSON.stringify(ai.params);

    writeSlot(ai.params, "msl", [0, 0]);
    expect(JSON.stringify(ai.params)).toBe(before);

    writeState(ai.params, { ...readState(ai.params), msl: [0, 0] });
    expect(JSON.stringify(ai.params)).toBe(before);
  });

  it("should remove a stored key when writeSlot is given both defaults", () => {
    const ai = freshAi();
    const before = JSON.stringify(ai.params);
    setEcmDueTick(ai, 720);

    writeSlot(ai.params, "msl", [0, 0]);

    expect(JSON.stringify(ai.params)).toBe(before);
  });

  it("should give one params text and one hash for never set, set then cleared, and cleared then restored (D-02)", () => {
    const never = freshAi();
    const cleared = freshAi();
    setEcmDueTick(cleared, 720);
    setLaunchAdjust(cleared, true);
    setEcmDueTick(cleared, 0);
    setLaunchAdjust(cleared, false);
    const restored = restoredParams(cleared.params);

    // The codec writes the keys in its own order, so the restored params are
    // compared with a restored copy of the AI that never set an entry.
    expect(JSON.stringify(cleared.params)).toBe(JSON.stringify(never.params));
    expect(JSON.stringify(restored)).toBe(
      JSON.stringify(restoredParams(never.params)),
    );
    expect(restored).toEqual(never.params);
    const hash = hashOfShipWith(never.params);
    expect(hashOfShipWith(cleared.params)).toBe(hash);
    expect(hashOfShipWith(restored)).toBe(hash);
  });

  it("should change the hash while an entry is set, so the key is hashed state", () => {
    const ai = freshAi();
    const pristine = hashOfShipWith({ ...ai.params });

    setLaunchAdjust(ai, true);

    expect(hashOfShipWith(ai.params)).not.toBe(pristine);
  });

  it("should read the largest legal tuple as it stands, also after the codec", () => {
    const ai = freshAi();
    ai.params["msl"] = [...LARGEST_MSL];

    expect(ecmDueTick(ai)).toBe(4294967295);
    expect(launchAdjust(ai)).toBe(true);
    expect(restoredParams(ai.params)["msl"]).toEqual(LARGEST_MSL);
  });

  it("should refuse a tick or a flag outside its domain and keep what is stored", () => {
    const ai = freshAi();
    setEcmDueTick(ai, 720);
    setLaunchAdjust(ai, true);

    setEcmDueTick(ai, 4294967296);
    setEcmDueTick(ai, -1);
    setEcmDueTick(ai, 1.5);
    setEcmDueTick(ai, Number.NaN);
    writeEntry(ai, "launchAdjust", 2);

    expect(ai.params["msl"]).toEqual([720, 1]);
  });

  it.each(HOSTILE_MSL)(
    "should read %s as 0 and false, through the codec too (T-34-14)",
    (_label, tuple) => {
      const ai = freshAi();
      ai.params["msl"] = [...tuple];
      const stored: AiComponent = { ...ai, params: restoredParams(ai.params) };

      for (const component of [ai, stored]) {
        expect(ecmDueTick(component)).toBe(0);
        expect(launchAdjust(component)).toBe(false);
        expect(readSlot(component.params, "msl")).toBeNull();
      }
    },
  );

  it.each(HOSTILE_MSL)(
    "should rebuild %s from the defaults at the next write",
    (_label, tuple) => {
      const set = freshAi();
      set.params["msl"] = [...tuple];
      const cleared = freshAi();
      cleared.params["msl"] = [...tuple];

      setEcmDueTick(set, 720);
      setLaunchAdjust(cleared, false);

      expect(set.params["msl"]).toEqual([720, 0]);
      expect(Object.hasOwn(cleared.params, "msl")).toBe(false);
    },
  );

  it("should do nothing on a component that is not priority-built", () => {
    const ai: AiComponent = {
      aiKey: "test-pilot",
      params: { msl: [720, 1] },
      wakeTick: 0,
      nextThinkTick: 0,
    };

    setEcmDueTick(ai, 9);
    setLaunchAdjust(ai, false);

    expect(ai.params).toEqual({ msl: [720, 1] });
    expect(ecmDueTick(ai)).toBe(0);
    expect(launchAdjust(ai)).toBe(false);
  });

  it("should never store a tuple outside its domain, and store none exactly when both entries read their defaults", () => {
    fc.assert(
      fc.property(fc.array(mslWrite, { minLength: 1 }), (writes) => {
        const ai = freshAi();

        for (const write of writes) {
          if (write.entry === "tick") setEcmDueTick(ai, write.value);
          else setLaunchAdjust(ai, write.value);
        }

        const atDefaults = ecmDueTick(ai) === 0 && !launchAdjust(ai);
        expect(Object.hasOwn(ai.params, "msl")).toBe(!atDefaults);
        if (!atDefaults) {
          expect(readSlot(ai.params, "msl")).toEqual([
            ecmDueTick(ai),
            launchAdjust(ai) ? 1 : 0,
          ]);
        }
      }),
    );
  });
});

describe("an msl at its defaults in the world (Phase 34 review WR-03)", () => {
  /** Each way a stored tuple enters a world outside the AI's own writers. */
  const ENTRANCES: readonly (readonly [
    string,
    (tuple: readonly number[]) => World,
  ])[] = [
    [
      "a spawn",
      (tuple) => worldWithPriorityShip({ ...freshAi().params, msl: tuple }),
    ],
    [
      "a restore from JSON",
      (tuple) => {
        const world = worldWithPriorityShip(freshAi().params);
        const text = JSON.stringify(snapshotWorld(world));
        const forged = JSON.parse(text) as {
          entities: { ai: AiComponent }[];
        };
        const [ship] = forged.entities;
        if (ship === undefined) throw new Error("no ship in the snapshot");
        ship.ai.params["msl"] = [...tuple];
        return restoreWorld(parseWorldSnapshot(forged));
      },
    ],
    [
      "the sanitiser of a live world",
      (tuple) => {
        const world = worldWithPriorityShip(freshAi().params);
        shipAi(world).params["msl"] = [...tuple];
        const [ship] = world.store.live;
        if (ship === undefined) throw new Error("no ship");
        // Leaving a default out normalises, like -0: no repair is counted.
        expect(sanitizeEntity(ship)).toBe(false);
        expect(ship.repairs).toBe(0);
        return world;
      },
    ],
  ];

  it.each(ENTRANCES)(
    "should leave no key after %s, and the hash of the world that never had it",
    (_name, enter) => {
      for (const tuple of [
        [0, 0],
        [-0, 0],
      ]) {
        const world = enter(tuple);

        expect(Object.hasOwn(shipAi(world).params, "msl")).toBe(false);
        expect(hashWorld(initFlightState(layout), world)).toBe(
          hashOfShipWith(freshAi().params),
        );
      }
    },
  );

  it.each(ENTRANCES)(
    "should keep a tuple with one entry set through %s",
    (_name, enter) => {
      for (const tuple of [
        [0, 1],
        [5, 0],
      ]) {
        const world = enter(tuple);

        expect(shipAi(world).params["msl"]).toEqual(tuple);
        expect(hashWorld(initFlightState(layout), world)).not.toBe(
          hashOfShipWith(freshAi().params),
        );
      }
    },
  );
});

// ---------------------------------------------------------------------------
// The fire param at creation (Phase 23.1, CBT-19, plan 23.1-20, A3)

/** The tree ids the priority module flies. */
const TREE_IDS = Object.keys(PRIORITY_TABLES.trees);

describe("createPriorityAi writes the fire param at creation (A3, plan 23.1-20)", () => {
  it("gives every record the fire param, whatever its tree, due tick and escort capacity, inside D-24's key list", () => {
    expect(TREE_IDS.length).toBeGreaterThan(0);
    fc.assert(
      fc.property(
        fc.constantFrom(...TREE_IDS),
        fc.integer({ min: 0, max: MAX_AI_TICK }),
        fc.integer({ min: 0, max: 16 }),
        (tree, dueTick, maxEscorts) => {
          const ai = createPriorityAi(tree, dueTick, maxEscorts);
          expect(ai.aiKey).toBe("priority");
          expect(ai.params["tree"]).toBe(tree);
          expect(ai.params["fire"]).toBe(true);
          expect(readSlot(ai.params, "fire")).toBe(true);
          const keys = Object.keys(ai.params);
          expect(keys.length).toBeLessThanOrEqual(MAX_PRIORITY_PARAM_KEYS);
          for (const key of keys) {
            expect(PRIORITY_PARAM_KEYS as readonly string[]).toContain(key);
          }
        },
      ),
    );
  });

  it("keeps the fire param through a v5 snapshot round trip", () => {
    const world = worldWithPriorityShip(
      createPriorityAi("trader", 9, 2).params,
    );
    const restored = restoreWorld(
      parseWorldSnapshot(
        JSON.parse(JSON.stringify(snapshotWorld(world))) as unknown,
      ),
    );
    const player = initFlightState(layout);
    expect(restored.store.live[0]?.ai?.params["fire"]).toBe(true);
    expect(hashWorld(player, restored)).toBe(hashWorld(player, world));
  });
});

// ---------------------------------------------------------------------------
// Totality of the think (milestone rule)

/** A context whose `ctl`, `view` and `random` fail the test when touched. */
function strictContext(
  params: Record<string, ParamValue>,
  touched: string[],
): AiContext {
  const watch = (label: string): object =>
    new Proxy(
      {},
      {
        get(_target, member): unknown {
          touched.push(`${label}.${String(member)}`);
          return () => {
            touched.push(`${label}.${String(member)}()`);
          };
        },
      },
    );
  return {
    self: 101,
    view: watch("view") as AiContext["view"],
    ctl: watch("ctl") as AiContext["ctl"],
    ai: { aiKey: "priority", params, wakeTick: 0, nextThinkTick: 0 },
    random: () => {
      touched.push("random()");
      return 0.5;
    },
  };
}

/** A context over a real view of an empty world: every member answers. */
function worldContext(params: Record<string, ParamValue>): AiContext {
  const world = createWorld(1);
  const player = initFlightState(layout);
  return {
    self: 101,
    view: createWorldView(world, player, layout),
    ctl: createShipControl(world, 101, player.tick),
    ai: { aiKey: "priority", params, wakeTick: 0, nextThinkTick: 0 },
    random: () => 0.5,
  };
}

/** A param value of any shape: malformed leaves, oversized arrays and strings. */
const anyParam = fc.oneof(
  fc.anything(),
  fc.double({ noNaN: false }),
  fc.constantFrom(Number.NaN, Infinity, -Infinity, undefined),
  fc.string({ minLength: MAX_SNAPSHOT_STRING_LENGTH + 1, maxLength: 400 }),
  fc.array(fc.oneof(fc.double(), fc.string(), fc.anything()), {
    minLength: MAX_SNAPSHOT_PARAM_LENGTH + 1,
    maxLength: 150,
  }),
);

const anyParams = fc.oneof(
  fc.dictionary(fc.string(), anyParam),
  fc.dictionary(fc.constantFrom(...PRIORITY_PARAM_KEYS), anyParam),
  fc.dictionary(
    fc.string({ minLength: MAX_SNAPSHOT_STRING_LENGTH + 1, maxLength: 300 }),
    anyParam,
    { minKeys: MAX_AI_PARAMS_KEYS + 1, maxKeys: MAX_AI_PARAMS_KEYS + 20 },
  ),
);

describe("priorityAi.think is total on malformed input", () => {
  it("never throws on any params, and ends with no periodic think", () => {
    fc.assert(
      fc.property(anyParams, (params) => {
        const ctx = worldContext(
          params as unknown as Record<string, ParamValue>,
        );
        expect(() => priorityAi.think(ctx)).not.toThrow();
        expect(ctx.ai.nextThinkTick).toBe(MAX_AI_TICK);
      }),
    );
  });

  it("touches no ShipControl, WorldView, random draw or param when the params name no tree", () => {
    fc.assert(
      fc.property(anyParams, (dictionary) => {
        const params = {
          ...(dictionary as unknown as Record<string, ParamValue>),
        };
        delete params["tree"];
        const before = JSON.stringify(params);
        const touched: string[] = [];
        const ctx = strictContext(params, touched);
        expect(() => priorityAi.think(ctx)).not.toThrow();
        expect(touched).toEqual([]);
        expect(JSON.stringify(ctx.ai.params)).toBe(before);
      }),
    );
  });

  it("also never throws through the registry entry, with the largest shape", () => {
    const ctx = worldContext(largestParams());
    expect(() => AI_REGISTRY.priority.think(ctx)).not.toThrow();
    expect(ctx.ai.nextThinkTick).toBe(MAX_AI_TICK);
  });
});

// ---------------------------------------------------------------------------
// The event entry (plan 23-05): dispatch by the active handler set

/**
 * The tables a dispatch test uses: two sets, each mapping one event to a
 * response that records what it hears (plan 23-11: a set maps an event name to
 * a response id, and the response table holds the functions).
 */
function recordingSets(heard: string[]) {
  return {
    handlerSets: {
      standard: { shipTargetLost: "standard_shipTargetLost" },
      docking: { shipAttacked: "standard_shipBeingAttacked" },
    },
    responses: {
      standard_shipTargetLost: (ctx: AiContext): void => {
        heard.push(`standard:shipTargetLost:${String(ctx.self)}`);
      },
      standard_shipBeingAttacked: (): void => {
        heard.push("docking:shipAttacked");
      },
    },
  } as const;
}

/** A forged event: any name, as a corrupt queue or a later caller might pass. */
function forged(name: string): AiEvent {
  return { to: 101, name: name as AiEventName };
}

describe("priorityOnEvent", () => {
  it("calls the handler the active handler set has for the event, with the context and the event", () => {
    const heard: string[] = [];
    const onEvent = priorityOnEvent(recordingSets(heard));
    const touched: string[] = [];

    onEvent(strictContext({ hs: "standard" }, touched), {
      to: 101,
      name: "shipTargetLost",
      b: 7,
    });

    expect(heard).toEqual(["standard:shipTargetLost:101"]);
  });

  it("calls nothing for an event the active set does not handle, even when another set does", () => {
    const heard: string[] = [];
    const onEvent = priorityOnEvent(recordingSets(heard));
    const touched: string[] = [];

    onEvent(strictContext({ hs: "standard" }, touched), {
      to: 101,
      name: "shipAttacked",
    });

    expect(heard).toEqual([]);
    expect(touched).toEqual([]);
  });

  it.each([
    ["no hs", {}],
    ["an unknown hs", { hs: "trader" }],
    ["a numeric hs", { hs: 5 }],
    ["an array hs", { hs: ["standard"] }],
    ["a null hs", { hs: null }],
    ["an inherited key as hs", { hs: "toString" }],
    ["__proto__ as hs", { hs: "__proto__" }],
  ] as const)("changes nothing with %s", (_label, params) => {
    const heard: string[] = [];
    const onEvent = priorityOnEvent(recordingSets(heard));
    const touched: string[] = [];
    const own: Record<string, ParamValue> = { ...params };

    onEvent(strictContext(own, touched), forged("shipTargetLost"));

    expect(heard).toEqual([]);
    expect(touched).toEqual([]);
    expect(own).toEqual({ ...params });
  });

  it.each([["toString"], ["constructor"], ["__proto__"], ["hasOwnProperty"]])(
    "changes nothing for the forged event name %s",
    (name) => {
      const heard: string[] = [];
      const onEvent = priorityOnEvent(recordingSets(heard));
      const touched: string[] = [];

      expect(() => {
        onEvent(strictContext({ hs: "standard" }, touched), forged(name));
      }).not.toThrow();

      expect(heard).toEqual([]);
      expect(touched).toEqual([]);
    },
  );
});

/** Any `hs` value: the two set ids, inherited names, and anything at all. */
const anyHs = fc.oneof(
  fc.constantFrom("standard", "docking", "toString", "__proto__", "valueOf"),
  fc.string(),
  fc.anything(),
);

/** Any event name: the closed list, inherited names, and any string. */
const anyEventName = fc.oneof(
  fc.constantFrom(...AI_EVENT_NAMES),
  fc.constantFrom("toString", "constructor", "__proto__", "valueOf"),
  fc.string(),
);

describe("priorityAi.onEvent is total", () => {
  it("never throws and touches no ShipControl, WorldView, random draw or param, for any params and event, with no response function", () => {
    // Plan 23-22 fills the response table; a response reads the view and
    // writes through the control (its own totality property lives in
    // tests/sim/ai/priority/responses.property.test.ts), so the dispatch
    // alone is checked here over the real handler sets.
    const onEvent = priorityOnEvent({
      handlerSets: PRIORITY_TABLES.handlerSets,
      responses: {},
    });
    expect(typeof onEvent).toBe("function");
    fc.assert(
      fc.property(
        anyParams,
        fc.option(anyHs, { nil: undefined }),
        anyEventName,
        (dictionary, hs, name) => {
          const params = { ...(dictionary as Record<string, ParamValue>) };
          if (hs === undefined) delete params["hs"];
          else params["hs"] = hs as ParamValue;
          const before = Object.entries(params);
          const touched: string[] = [];

          expect(() =>
            onEvent(strictContext(params, touched), forged(name)),
          ).not.toThrow();

          expect(touched).toEqual([]);
          expect(Object.entries(params)).toEqual(before);
        },
      ),
    );
  });

  it("dispatches exactly when hs names a set that handles the event, for any params and event", () => {
    fc.assert(
      fc.property(
        anyParams,
        fc.option(anyHs, { nil: undefined }),
        anyEventName,
        (dictionary, hs, name) => {
          const params = { ...(dictionary as Record<string, ParamValue>) };
          if (hs === undefined) delete params["hs"];
          else params["hs"] = hs as ParamValue;
          const heard: string[] = [];
          const onEvent = priorityOnEvent(recordingSets(heard));

          expect(() =>
            onEvent(strictContext(params, []), forged(name)),
          ).not.toThrow();

          const expected =
            hs === "standard" && name === "shipTargetLost"
              ? ["standard:shipTargetLost:101"]
              : hs === "docking" && name === "shipAttacked"
                ? ["docking:shipAttacked"]
                : [];
          expect(heard).toEqual(expected);
        },
      ),
    );
  });
});
