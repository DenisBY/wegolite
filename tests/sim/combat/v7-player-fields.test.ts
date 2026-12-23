// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The player-side v7 combat fields (FOUND-23, D-09; plan 34-05): the missile
 * status, the active pylon, the target of each pylon, the target memory, the
 * running E.C.M. and the injector switch.
 *
 * Each member is absent while it carries nothing, so a fresh state stays
 * pristine and prints the version-6 text (D-02). A member that is there prints
 * its part after `hold:`, in the order `mst:`, `pyl:`, `ptg:`, `tmem:`, `ecm:`,
 * `inj:on`, and `sanitizeCombat` repairs a wrong one with one repair.
 *
 * What a dock, a launch and a hyperspace arrival clear follows
 * `PlayerEntity.m:6258-6295`, `:6392-6486`, `:6488-6529` and `:6913-6981`: no
 * armed status and no target of a missile or of the memory outlives its world.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  createPlayerCombatState,
  isPristineCombat,
  sanitizeCombat,
  serializeCombat,
} from "../../../src/sim/combat/state.js";
import type { PlayerCombatState } from "../../../src/sim/combat/state.js";
import { stepPlayerCombat } from "../../../src/sim/combat/step.js";
import type { SimEvent } from "../../../src/sim/events.js";
import { ZERO_INTENT } from "../../../src/sim/flight/controller.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import { DT } from "../../../src/sim/time.js";
import { MAIN_STATION_ID } from "../../../src/sim/world/ids.js";
import { hashWorld } from "../../../src/sim/world/serialize.js";
import { createWorld } from "../../../src/sim/world/world.js";
import { laveFixture } from "../../helpers/lave.js";

/** The text of a fresh combat state before plan 34-05 (pristine-omit, D-08). */
const PRISTINE_TEXT =
  "combat=view:fore|shield:128.000000,128.000000|energy:256.000000|cabin:60.000000|temp:0.000000,0.000000,0.000000,0.000000|shot:12000,12000,12000,12000|ident:false:0";

const V7_KEYS = [
  "missileStatus",
  "activePylon",
  "pylonTargets",
  "targetMemory",
  "ecmTicksLeft",
  "injectorsOn",
] as const;
type V7Key = (typeof V7_KEYS)[number];

/** A valid value of each member and the part it prints. */
const PARTS: readonly (readonly [V7Key, unknown, string])[] = [
  ["missileStatus", "armed", "mst:armed"],
  ["missileStatus", "locked", "mst:locked"],
  ["activePylon", 2, "pyl:2"],
  ["pylonTargets", [0, 107, 0, 101], "ptg:0,107,0,101"],
  [
    "targetMemory",
    { ids: slots(109, 0, 101), index: 2 },
    "tmem:2;109,0,101,0,0,0,0,0,0,0,0,0,0,0,0,0",
  ],
  ["ecmTicksLeft", 300, "ecm:300"],
  ["injectorsOn", true, "inj:on"],
];

describe("createPlayerCombatState", () => {
  it("should start without any player v7 field and stay pristine", () => {
    // Arrange
    const state = createPlayerCombatState();

    // Act
    const pristine = isPristineCombat(state);

    // Assert
    for (const key of V7_KEYS) expect(state).not.toHaveProperty(key);
    expect(pristine).toBe(true);
  });

  it("should serialise a fresh state to the text it had before the fields existed", () => {
    expect(serializeCombat(createPlayerCombatState())).toBe(PRISTINE_TEXT);
  });
});

describe("isPristineCombat", () => {
  it.each(PARTS)(
    "should report a state with %s %j as not pristine",
    (key, value) => {
      expect(isPristineCombat(stateWith({ [key]: value }))).toBe(false);
    },
  );
});

describe("serializeCombat", () => {
  it.each(PARTS)(
    "should print %s %j as %s after the version-6 text",
    (key, value, part) => {
      expect(serializeCombat(stateWith({ [key]: value }))).toBe(
        `${PRISTINE_TEXT}|${part}`,
      );
    },
  );

  it("should print the six parts after hold: in the order mst, pyl, ptg, tmem, ecm, inj", () => {
    // Arrange: set in the reverse order, so that only the serializer orders them.
    const state = stateWith({
      injectorsOn: true,
      ecmTicksLeft: 1,
      targetMemory: { ids: slots(101, 102), index: 0 },
      pylonTargets: [102, 0, 0, 101],
      activePylon: 3,
      missileStatus: "locked",
      hold: [{ commodity: "food", amount: 2 }],
    });

    // Act
    const text = serializeCombat(state);

    // Assert
    expect(text).toBe(
      `${PRISTINE_TEXT}|hold:food,2|mst:locked|pyl:3|ptg:102,0,0,101|tmem:0;101,102,0,0,0,0,0,0,0,0,0,0,0,0,0,0|ecm:1|inj:on`,
    );
  });
});

describe("sanitizeCombat", () => {
  it.each<readonly [V7Key, unknown]>([
    ["missileStatus", "armed"],
    ["missileStatus", "locked"],
    ["activePylon", 1],
    ["activePylon", 3],
    ["pylonTargets", [0, 0, 0, 101]],
    ["pylonTargets", [MAIN_STATION_ID, 0, 0, 0xffffffff]],
    ["pylonTargets", [101, 101, 0, 0]],
    ["targetMemory", { ids: slots(101), index: 0 }],
    ["targetMemory", { ids: slots(MAIN_STATION_ID, 0xffffffff), index: 15 }],
    ["targetMemory", { ids: slots(101, 0, 0, 102), index: 2 }],
    ["ecmTicksLeft", 1],
    ["ecmTicksLeft", 300],
    ["injectorsOn", true],
  ])("should leave %s %j alone, no repair", (key, value) => {
    // Arrange
    const state = stateWith({ [key]: value });

    // Act
    const count = sanitizeCombat(state);

    // Assert
    expect(state[key]).toEqual(value);
    expect(count).toBe(0);
  });

  it.each<readonly [V7Key, unknown]>([
    ["missileStatus", "safe"],
    ["missileStatus", 1],
    ["missileStatus", null],
    ["activePylon", 0],
    ["activePylon", 4],
    ["activePylon", 1.5],
    ["activePylon", Number.NaN],
    ["activePylon", "2"],
    ["pylonTargets", null],
    ["pylonTargets", 101],
    ["pylonTargets", { 0: 101, length: 4 }],
    ["pylonTargets", [-1, 1.5, Number.NaN, "101"]],
    ["pylonTargets", [0, 0, 0, 0, 101]],
    ["targetMemory", null],
    ["targetMemory", slots(101)],
    ["targetMemory", { index: 0 }],
    ["targetMemory", { ids: { 0: 101, length: 16 }, index: 0 }],
    ["targetMemory", { ids: slots(101).slice(1), index: 0 }],
    ["targetMemory", { ids: [...slots(101), 0], index: 0 }],
    ["targetMemory", { ids: slots(-1), index: 0 }],
    ["ecmTicksLeft", 0],
    ["ecmTicksLeft", 301],
    ["ecmTicksLeft", 1.5],
    ["ecmTicksLeft", Number.POSITIVE_INFINITY],
    ["injectorsOn", false],
    ["injectorsOn", 1],
  ])("should remove %s %j, one repair", (key, value) => {
    // Arrange
    const state = stateWith({ [key]: value });

    // Act
    const count = sanitizeCombat(state);

    // Assert
    expect(state).toStrictEqual(createPlayerCombatState());
    expect(count).toBe(1);
  });

  it.each<readonly [V7Key, unknown]>([
    ["pylonTargets", []],
    ["pylonTargets", [0]],
    ["pylonTargets", [0, 0, 0, 0]],
    ["pylonTargets", [0, 0, 0, 0, 0, 0]],
    ["targetMemory", { ids: slots(), index: 7 }],
  ])(
    "should remove %s %j without a repair: blank means absent",
    (key, value) => {
      // Arrange
      const state = stateWith({ [key]: value });

      // Act
      const count = sanitizeCombat(state);

      // Assert
      expect(state).toStrictEqual(createPlayerCombatState());
      expect(count).toBe(0);
    },
  );

  it.each<readonly [string, readonly unknown[], readonly unknown[]]>([
    ["fill a list of one", [107], [107, 0, 0, 0]],
    ["fill a list of three", [0, 107, 101], [0, 107, 101, 0]],
    ["cut a list of five", [0, 107, 0, 101, 102], [0, 107, 0, 101]],
    ["blank a bad id in place", [101, -1, 1.5, 107], [101, 0, 0, 107]],
    ["blank an id above a uint32", [2 ** 32, 107, 0, 0], [0, 107, 0, 0]],
  ])("should %s of pylon targets, one repair", (_what, list, expected) => {
    // Arrange
    const state = stateWith({ pylonTargets: list });

    // Act
    const count = sanitizeCombat(state);

    // Assert
    expect(state.pylonTargets).toStrictEqual(expected);
    expect(count).toBe(1);
  });

  it("should give the pylon targets [107] and [107, 0, 0, 0] one text", () => {
    // Arrange
    const short = stateWith({ pylonTargets: [107] });
    const full = stateWith({ pylonTargets: [107, 0, 0, 0] });

    // Act
    sanitizeCombat(short);
    sanitizeCombat(full);

    // Assert
    expect(serializeCombat(short)).toBe(serializeCombat(full));
    expect(serializeCombat(full)).toBe(`${PRISTINE_TEXT}|ptg:107,0,0,0`);
  });

  it.each<readonly [string, readonly unknown[], readonly unknown[]]>([
    [
      "a bad id in slot 2",
      slots(101, 102, Number.NaN, 104),
      slots(101, 102, 0, 104),
    ],
    [
      "the id of slot 1 again in slot 5",
      slots(101, 102, 0, 104, 105, 102, 107),
      slots(101, 102, 0, 104, 105, 0, 107),
    ],
    [
      "a bad id and a repeated one",
      slots("101", 102, 102, 103),
      slots(0, 102, 0, 103),
    ],
  ])(
    "should blank %s of the target memory in its own slot and keep the index, one repair",
    (_what, ids, expected) => {
      // Arrange
      const state = stateWith({ targetMemory: { ids, index: 6 } });

      // Act
      const count = sanitizeCombat(state);

      // Assert
      expect(state.targetMemory).toStrictEqual({ ids: expected, index: 6 });
      expect(count).toBe(1);
    },
  );

  it.each([16, -1, 1.5, Number.NaN, "3", undefined])(
    "should set a target memory index of %s to 0 and keep every slot, one repair",
    (index) => {
      // Arrange
      const ids = slots(101, 0, 102);
      const state = stateWith({ targetMemory: { ids: [...ids], index } });

      // Act
      const count = sanitizeCombat(state);

      // Assert
      expect(state.targetMemory).toStrictEqual({ ids, index: 0 });
      expect(count).toBe(1);
    },
  );

  it("should always repair any mix of values in one pass and leave a text without NaN or undefined", () => {
    const id = fc.oneof(
      fc.constantFrom<unknown>(0, 3, 101, 102, 0xffffffff, 2 ** 32, -1, "101"),
      fc.double(),
      fc.anything(),
    );
    const anyIndex = fc.oneof(fc.integer({ min: -1, max: 16 }), fc.anything());
    const memory = fc.record({
      ids: fc.oneof(
        // 16 slots is the rule of the memory; the other lengths are wrong ones.
        fc.array(id, { minLength: 16, maxLength: 16 }),
        fc.array(id),
        fc.anything(),
      ),
      index: anyIndex,
    });
    const members = fc.record(
      {
        missileStatus: fc.oneof(
          fc.constantFrom("armed", "locked"),
          fc.anything(),
        ),
        activePylon: fc.oneof(fc.integer({ min: 0, max: 4 }), fc.anything()),
        pylonTargets: fc.oneof(fc.array(id), fc.anything()),
        targetMemory: fc.oneof(memory, fc.anything()),
        ecmTicksLeft: fc.oneof(fc.integer({ min: 0, max: 301 }), fc.anything()),
        injectorsOn: fc.oneof(fc.boolean(), fc.anything()),
      },
      { requiredKeys: [] },
    );
    fc.assert(
      fc.property(members, (values) => {
        // Arrange
        const state = stateWith(values);

        // Act
        const first = sanitizeCombat(state);
        const once = structuredClone(state);
        const second = sanitizeCombat(state);

        // Assert
        expect(first).toBeLessThanOrEqual(V7_KEYS.length);
        expect(second).toBe(0);
        expect(state).toStrictEqual(once);
        const text = serializeCombat(state);
        expect(text).not.toMatch(/NaN|undefined/);
        expect(text.startsWith(PRISTINE_TEXT)).toBe(true);
        expect(state.pylonTargets?.length ?? 4).toBe(4);
        expect(state.targetMemory?.ids.length ?? 16).toBe(16);
      }),
    );
  });
});

describe("hashWorld with the player v7 fields", () => {
  const { layout } = laveFixture();

  function hashOf(combat?: PlayerCombatState): string {
    return hashWorld(initFlightState(layout), createWorld(0x3405), combat);
  }

  it.each(PARTS)(
    "should hash a state that differs only in %s %j differently",
    (key, value) => {
      expect(hashOf(stateWith({ [key]: value }))).not.toBe(hashOf());
    },
  );

  it("should hash blank pylon targets and a blank target memory as if no combat state were given", () => {
    // Arrange
    const blank = stateWith({
      pylonTargets: [0, 0, 0, 0],
      targetMemory: { ids: slots(), index: 0 },
    });

    // Act
    const hash = hashOf(blank);

    // Assert
    expect(hash).toBe(hashOf());
  });
});

describe("stepPlayerCombat", () => {
  const { layout } = laveFixture();

  const ALL_SET = {
    missileStatus: "locked",
    activePylon: 2,
    pylonTargets: [101, 0, 102, 0],
    targetMemory: { ids: slots(101, 102), index: 1 },
    ecmTicksLeft: 120,
    injectorsOn: true,
  } as const;
  const KEPT_IN_FLIGHT = {
    activePylon: 2,
    ecmTicksLeft: 120,
    injectorsOn: true,
  };

  it.each<
    readonly [
      string,
      FlightState["mode"],
      readonly SimEvent[],
      Partial<typeof ALL_SET>,
    ]
  >([
    [
      "clear all six on a dock",
      "docked",
      [{ kind: "docked", via: "manual", clockDelta: 0 }],
      {},
    ],
    [
      "clear the status and the targets on a launch, and keep the rest",
      "launching",
      [{ kind: "launched" }],
      KEPT_IN_FLIGHT,
    ],
    [
      "clear the status and the targets on a hyperspace arrival, and keep the rest",
      "inFlight",
      [
        {
          kind: "hyperspaceJumped",
          destinationId: "g0-s129",
          clockDeltaSeconds: 0,
          fuelCost: 0,
        },
      ],
      KEPT_IN_FLIGHT,
    ],
    ["keep all six on any other tick", "inFlight", [], ALL_SET],
  ])("should %s", (_what, mode, events, expected) => {
    // Arrange
    const player = initFlightState(layout);
    player.mode = mode;
    const combat = stateWith(ALL_SET);

    // Act
    stepPlayerCombat(
      combat,
      player,
      ZERO_INTENT,
      [],
      events,
      undefined,
      DT,
      layout,
    );

    // Assert
    const left = V7_KEYS.filter((key) => key in combat);
    expect(Object.fromEntries(left.map((key) => [key, combat[key]]))).toEqual(
      expected,
    );
  });
});

// Helpers

/** A fresh state with `values` set on it, whatever their types. */
function stateWith(values: Record<string, unknown>): PlayerCombatState {
  return Object.assign(createPlayerCombatState(), structuredClone(values));
}

/** The 16 slots of a target memory: `first` in order, then blanks. */
function slots(...first: unknown[]): unknown[] {
  return Array.from({ length: 16 }, (_, slot) => first[slot] ?? 0);
}
