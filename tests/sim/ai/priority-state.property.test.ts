// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The packed priority-AI state (Phase 23 D-24, plan 23-08 Task 2): the
 * engine-slot and write-through rules, the `def` liveness rule and bound, and
 * the snapshot round trip.
 *
 * Engine-side slots (Oolite's ship ivars, which the constructor never touches)
 * act on any priority-built component, started or not, and survive the start;
 * script-side and shared slots act only on a started one (round-2 R2-H2).
 * Every write changes only its own slot or entry.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { startPriority } from "../../../src/sim/ai/priority/engine.js";
import {
  MAX_DEFENSE_TARGETS,
  PRIORITY_PARAM_KEYS,
  addDefenseTarget,
  cargoDemand,
  clearDefenseTargets,
  commsPersonality,
  commsRole,
  defenseTargets,
  dockInstruction,
  ecmDueTick,
  foundTarget,
  isStarted,
  lastCommHeard,
  lastCommSent,
  launchAdjust,
  launchEndTick,
  maxEscorts,
  messageExpiryTick,
  playerRole,
  playerRoleKnown,
  primaryAggressor,
  readSlot,
  readState,
  removeDefenseTarget,
  setCargoDemand,
  setCommsPersonality,
  setCommsRole,
  setDockInstruction,
  setEcmDueTick,
  setFoundTarget,
  setLastCommHeard,
  setLastCommSent,
  setLaunchAdjust,
  setLaunchEndTick,
  setMaxEscorts,
  setMessageExpiryTick,
  setPlayerRole,
  setPlayerRoleKnown,
  setPrimaryAggressor,
  setWormholeTargetUntil,
  wormholeTargetUntil,
  writeState,
} from "../../../src/sim/ai/priority/state.js";
import type { PriorityParamKey } from "../../../src/sim/ai/priority/state.js";
import { createPriorityAi } from "../../../src/sim/ai/priority.js";
import type {
  AiComponent,
  AiContext,
  ParamValue,
} from "../../../src/sim/ai/types.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import { identity, vec } from "../../../src/sim/math.js";
import { createShipControl } from "../../../src/sim/world/control-impl.js";
import {
  MAX_AI_PARAMS_KEYS,
  MAX_ENTITY_MAGNITUDE,
  MAX_SNAPSHOT_PARAM_LENGTH,
  MAX_SNAPSHOT_STRING_LENGTH,
} from "../../../src/sim/world/limits.js";
import {
  parseWorldSnapshot,
  restoreWorld,
  snapshotWorld,
} from "../../../src/sim/world/snapshot.js";
import { createWorldView } from "../../../src/sim/world/view-impl.js";
import {
  commitWorld,
  createWorld,
  spawnEntity,
} from "../../../src/sim/world/world.js";
import { laveFixture } from "../../helpers/lave.js";

const { layout } = laveFixture();

describe("the start", () => {
  it("should keep a launch end, an escort capacity, a primary aggressor and a defense target written before it", () => {
    // Arrange: a component fresh from createPriorityAi, written to by the
    // world before its first think (plans 23-18, 23-24, 23-11).
    const ai = createPriorityAi("trader", 50, 3);
    const live = (id: number): boolean => id === 7;
    setLaunchEndTick(ai, 900);
    setPrimaryAggressor(ai, 9);
    expect(addDefenseTarget(ai, 7, live)).toBe(true);

    // Act
    startPriority(contextFor(ai, 120), {});

    // Assert: the engine-side slots as written, the script side reset.
    expect(isStarted(ai)).toBe(true);
    expect(launchEndTick(ai)).toBe(900);
    expect(maxEscorts(ai)).toBe(3);
    expect(primaryAggressor(ai)).toBe(9);
    expect(defenseTargets(ai, live)).toEqual([7]);
    expect(lastCommSent(ai)).toBe(0);
    expect(playerRoleKnown(ai)).toBe(false);
    expect(commsRole(ai)).toBe("generic");
    expect(commsPersonality(ai)).toBe("generic");
    expect(playerRole(ai)).toBeNull();
  });

  it("should keep the tick of the ship's E.C.M. and the launch adjust written before it (plan 34-06)", () => {
    // Arrange: Oolite's missile script sets the launch adjust as the missile
    // spawns, before its first reconsideration (oolite-missileAI.js:42-45).
    const ai = createPriorityAi("trader", 50);
    setEcmDueTick(ai, 720);
    setLaunchAdjust(ai, true);

    // Act
    startPriority(contextFor(ai, 120), {});

    // Assert
    expect(isStarted(ai)).toBe(true);
    expect(ecmDueTick(ai)).toBe(720);
    expect(launchAdjust(ai)).toBe(true);
  });

  it("should reset the script-side and shared state a second start finds", () => {
    // Arrange
    const ai = createPriorityAi("trader", 0);
    startPriority(contextFor(ai, 0), {});
    setLastCommSent(ai, 40);
    setPlayerRoleKnown(ai, true);
    setCommsRole(ai, "trader");
    setPlayerRole(ai, "player-unknown");
    setCargoDemand(ai, "cargodemand", 4);
    setMessageExpiryTick(ai, 77);

    // Act
    startPriority(contextFor(ai, 200), {});

    // Assert
    expect(lastCommSent(ai)).toBe(0);
    expect(playerRoleKnown(ai)).toBe(false);
    expect(commsRole(ai)).toBe("generic");
    expect(playerRole(ai)).toBeNull();
    expect(cargoDemand(ai, "cargodemand")).toBe(-1);
    expect(messageExpiryTick(ai)).toBe(77);
  });
});

describe("the engine-side accessors", () => {
  it("should store a write on an unstarted priority-built component and read it back", () => {
    // Arrange
    const ai = createPriorityAi("trader", 10);

    // Act
    setLaunchEndTick(ai, 4321);
    setWormholeTargetUntil(ai, 600);
    setFoundTarget(ai, 12);
    setDockInstruction(ai, {
      stage: 2,
      matchRotation: 1,
      speed: 50,
      range: 5000,
    });

    // Assert
    expect(isStarted(ai)).toBe(false);
    expect(launchEndTick(ai)).toBe(4321);
    expect(wormholeTargetUntil(ai)).toBe(600);
    expect(foundTarget(ai)).toBe(12);
    expect(dockInstruction(ai)).toEqual({
      stage: 2,
      matchRotation: 1,
      speed: 50,
      range: 5000,
    });
  });

  it("should do nothing on a component that is not priority-built", () => {
    // Arrange
    const ai: AiComponent = {
      aiKey: "test-pilot",
      params: {},
      wakeTick: 0,
      nextThinkTick: 0,
    };

    // Act
    setLaunchEndTick(ai, 4321);
    addDefenseTarget(ai, 5, () => true);

    // Assert
    expect(ai.params).toEqual({});
    expect(launchEndTick(ai)).toBe(0);
  });
});

describe("the script-side and shared accessors", () => {
  it("should refuse a write before the start and read the documented defaults", () => {
    // Arrange
    const ai = createPriorityAi("trader", 10);
    const before = JSON.stringify(ai.params);

    // Act
    setLastCommHeard(ai, 30);
    setPlayerRoleKnown(ai, true);
    setCommsPersonality(ai, "brave");
    setPlayerRole(ai, "player-unknown");
    setCargoDemand(ai, "cargodemandpaid", 1);

    // Assert
    expect(JSON.stringify(ai.params)).toBe(before);
    expect(lastCommHeard(ai)).toBe(0);
    expect(playerRoleKnown(ai)).toBe(false);
    expect(commsPersonality(ai)).toBe("generic");
    expect(playerRole(ai)).toBeNull();
    expect(cargoDemand(ai, "cargodemandpaid")).toBe(-1);
  });
});

describe("the defense targets", () => {
  it("should list live ids only, and count only live ids against MAX_DEFENSE_TARGETS", () => {
    // Arrange: a full list whose ids all died.
    const ai = createPriorityAi("trader", 0);
    const alive = new Set<number>();
    for (let id = 1; id <= MAX_DEFENSE_TARGETS; id += 1) alive.add(id);
    const isLive = (id: number): boolean => alive.has(id);
    for (let id = 1; id <= MAX_DEFENSE_TARGETS; id += 1) {
      addDefenseTarget(ai, id, isLive);
    }
    expect(addDefenseTarget(ai, 99, isLive)).toBe(false);
    alive.clear();
    alive.add(99);

    // Act
    const added = addDefenseTarget(ai, 99, isLive);

    // Assert
    expect(added).toBe(true);
    expect(defenseTargets(ai, isLive)).toEqual([99]);
    expect(readSlot(ai.params, "def")).toEqual([99]);
  });

  it("should never store more than MAX_DEFENSE_TARGETS ids, and survive a snapshot unchanged, over any history", () => {
    fc.assert(
      fc.property(
        // Long histories: a list has to fill before the bound is at stake.
        fc.array(defenseOperation, { minLength: 1, size: "medium" }),
        (operations) => {
          // Arrange: every id of the pool starts alive.
          const ai = createPriorityAi("trader", 0);
          const alive = new Set<number>();
          for (let id = 1; id <= POOL_SIZE; id += 1) alive.add(id);
          const isLive = (id: number): boolean => alive.has(id);
          let longest = 0;
          let deadAfterWrite = 0;

          // Act
          for (const op of operations) {
            switch (op.kind) {
              case "spawn":
                alive.add(op.id);
                break;
              case "die":
                alive.delete(op.id);
                break;
              case "add":
                addDefenseTarget(ai, op.id, isLive);
                break;
              case "remove":
                removeDefenseTarget(ai, op.id, isLive);
                break;
              case "clear":
                clearDefenseTargets(ai);
                break;
            }
            const stored = ai.params["def"];
            if (op.kind === "add" || op.kind === "remove") {
              // Every write first drops the ids no longer live (round-3 R3-M1).
              const ids = Array.isArray(stored) ? stored : [];
              deadAfterWrite += ids.filter(
                (id) => typeof id !== "number" || !isLive(id),
              ).length;
            }
            longest = Math.max(
              longest,
              Array.isArray(stored) ? stored.length : 0,
            );
          }

          // Assert: the stored list never passed the bound and never kept a
          // dead id past a write, and the snapshot gives it back unchanged.
          expect(longest).toBeLessThanOrEqual(MAX_DEFENSE_TARGETS);
          expect(deadAfterWrite).toBe(0);
          expect(roundTrip(ai.params)["def"]).toEqual(ai.params["def"]);
        },
      ),
    );
  });
});

describe("the packed state", () => {
  it("should keep MAX_DEFENSE_TARGETS at Oolite's MAX_TARGETS, inside the snapshot's array bound", () => {
    expect(MAX_DEFENSE_TARGETS).toBe(24);
    expect(MAX_DEFENSE_TARGETS).toBeLessThanOrEqual(MAX_SNAPSHOT_PARAM_LENGTH);
  });

  it("should decode any params without throwing and encode back inside the v5 bounds", () => {
    fc.assert(
      fc.property(anyParams, (dictionary) => {
        // Arrange
        const params = dictionary as Record<string, ParamValue>;

        // Act
        const out: Record<string, ParamValue> = {};
        writeState(out, readState(params));

        // Assert
        expect(Object.keys(out).length).toBeLessThanOrEqual(
          PRIORITY_PARAM_KEYS.length,
        );
        for (const value of Object.values(out)) expectInBounds(value);
        expect(roundTrip(out)).toEqual(out);
      }),
    );
  });

  it("should change only its own slot or entry on any accessor write", () => {
    fc.assert(
      fc.property(
        anyParams,
        fc.boolean(),
        fc.constantFrom(...WRITERS),
        fc.nat({ max: 0xffff }),
        (dictionary, started, writer, value) => {
          // Arrange
          const params: Record<string, ParamValue> = {
            ...(dictionary as Record<string, ParamValue>),
            tree: "trader",
          };
          if (started) params["__ltcache"] = new Array<number>(17).fill(0);
          const ai: AiComponent = {
            aiKey: "priority",
            params,
            wakeTick: 0,
            nextThinkTick: 0,
          };
          const before = { ...params };
          const ownBefore = writer.entries(ai);

          // Act
          writer.write(ai, value);

          // Assert: every other key as it was, every other entry of its own
          // key as it read before.
          for (const key of Object.keys({ ...before, ...params })) {
            if (key === writer.key) continue;
            expect(params[key], key).toEqual(before[key]);
          }
          const ownAfter = writer.entries(ai);
          ownAfter.forEach((entry, index) => {
            if (index !== writer.index) {
              expect(entry, `${writer.name}[${String(index)}]`).toEqual(
                ownBefore[index],
              );
            }
          });
        },
      ),
    );
  });

  it("should store an engine-side write on an unstarted component, keep it through the start, and refuse a script-side one", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...WRITERS),
        fc.integer({ min: 1, max: 0xffff }),
        (writer, value) => {
          // Arrange
          const ai = createPriorityAi("trader", 0);
          const before = writer.entries(ai);

          // Act
          writer.write(ai, value);
          const written = writer.entries(ai);
          startPriority(contextFor(ai, 10), {});

          // Assert
          if (writer.side === "engine") {
            expect(written).not.toEqual(before);
            expect(writer.entries(ai)).toEqual(written);
          } else {
            expect(written).toEqual(before);
          }
        },
      ),
    );
  });
});

// Helpers

/** A context over a real view and control of an empty world at `tick`. */
function contextFor(ai: AiComponent, tick: number): AiContext {
  const world = createWorld(1);
  const player = initFlightState(layout);
  player.tick = tick;
  return {
    self: 101,
    view: createWorldView(world, player, layout),
    ctl: createShipControl(world, 101, tick),
    ai,
    random: () => 0.5,
  };
}

/** The params after `snapshotWorld` and the v5 parser, on a spawned ship. */
function roundTrip(
  params: Record<string, ParamValue>,
): Record<string, ParamValue> {
  const world = createWorld(0x2308);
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
      ai: {
        aiKey: "priority",
        params: { ...params },
        wakeTick: 0,
        nextThinkTick: 0,
      },
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  commitWorld(world);
  const parsed = parseWorldSnapshot(
    JSON.parse(JSON.stringify(snapshotWorld(world))) as unknown,
  );
  const ai = restoreWorld(parsed).store.live[0]?.ai;
  if (ai === undefined || ai === null) throw new Error("no AI restored");
  return { ...ai.params };
}

function expectInBounds(value: ParamValue): void {
  if (typeof value === "number") {
    expect(Number.isFinite(value)).toBe(true);
    expect(Math.abs(value)).toBeLessThanOrEqual(MAX_ENTITY_MAGNITUDE);
  } else if (typeof value === "string") {
    expect(value.length).toBeLessThanOrEqual(MAX_SNAPSHOT_STRING_LENGTH);
  } else if (value !== null && typeof value === "object") {
    const items: readonly (number | string)[] = value;
    expect(items.length).toBeLessThanOrEqual(MAX_SNAPSHOT_PARAM_LENGTH);
    for (const item of items) expectInBounds(item);
  }
}

type DefenseOperation =
  | { readonly kind: "spawn" | "die" | "add" | "remove"; readonly id: number }
  | { readonly kind: "clear" };

/**
 * Ids from a pool a little larger than the bound, so lists fill, ships die
 * while listed and ids are reused (as `MAX_ENTITIES` allows).
 */
const POOL_SIZE = 32;
const poolId = fc.integer({ min: 1, max: POOL_SIZE });

/** Adds weighted up so a history reaches a full list. */
const defenseOperation: fc.Arbitrary<DefenseOperation> = fc.oneof(
  {
    arbitrary: fc.record({ kind: fc.constant("add" as const), id: poolId }),
    weight: 8,
  },
  {
    arbitrary: fc.record({ kind: fc.constant("die" as const), id: poolId }),
    weight: 2,
  },
  {
    arbitrary: fc.record({ kind: fc.constant("spawn" as const), id: poolId }),
    weight: 2,
  },
  {
    arbitrary: fc.record({ kind: fc.constant("remove" as const), id: poolId }),
    weight: 1,
  },
  { arbitrary: fc.record({ kind: fc.constant("clear" as const) }), weight: 1 },
);

/** A param value of any shape: malformed leaves, oversized arrays and strings. */
const anyParam = fc.oneof(
  fc.anything(),
  fc.double(),
  fc.array(fc.oneof(fc.double(), fc.integer(), fc.string())),
  fc.array(fc.integer({ min: -2, max: 200 })),
  fc.string({ minLength: MAX_SNAPSHOT_STRING_LENGTH + 1, maxLength: 300 }),
);

const anyParams = fc.oneof(
  fc.dictionary(fc.constantFrom(...PRIORITY_PARAM_KEYS), anyParam),
  fc.dictionary(fc.string(), anyParam, { maxKeys: MAX_AI_PARAMS_KEYS }),
);

/** One accessor write: its key, the entry it owns, and how to read the key's entries. */
interface Writer {
  readonly name: string;
  readonly key: PriorityParamKey;
  /** The entry index it owns in its key's entries (-1: the whole key). */
  readonly index: number;
  readonly side: "engine" | "script";
  readonly write: (ai: AiComponent, value: number) => void;
  readonly entries: (ai: AiComponent) => readonly unknown[];
}

const refs = (ai: AiComponent): readonly unknown[] => [
  null,
  null,
  null,
  primaryAggressor(ai),
  foundTarget(ai),
  null,
];
const timers = (ai: AiComponent): readonly unknown[] => [
  messageExpiryTick(ai),
  launchEndTick(ai),
  wormholeTargetUntil(ai),
];
const msl = (ai: AiComponent): readonly unknown[] => [
  ecmDueTick(ai),
  launchAdjust(ai),
];
const comm = (ai: AiComponent): readonly unknown[] => [
  lastCommSent(ai),
  lastCommHeard(ai),
  playerRoleKnown(ai),
];
const crp = (ai: AiComponent): readonly unknown[] => [
  commsRole(ai),
  commsPersonality(ai),
];
const cd = (ai: AiComponent): readonly unknown[] =>
  (
    [
      "cargodemand",
      "cargodemanded",
      "cargodemandmet",
      "cargodemandpaid",
      "cargoDropped",
    ] as const
  ).map((field) => cargoDemand(ai, field));

const WRITERS: readonly Writer[] = [
  {
    name: "setPrimaryAggressor",
    key: "refs",
    index: 3,
    side: "engine",
    write: (ai, v) => setPrimaryAggressor(ai, v),
    entries: refs,
  },
  {
    name: "setFoundTarget",
    key: "refs",
    index: 4,
    side: "engine",
    write: (ai, v) => setFoundTarget(ai, v),
    entries: refs,
  },
  {
    name: "setMessageExpiryTick",
    key: "timers",
    index: 0,
    side: "engine",
    write: (ai, v) => setMessageExpiryTick(ai, v),
    entries: timers,
  },
  {
    name: "setLaunchEndTick",
    key: "timers",
    index: 1,
    side: "engine",
    write: (ai, v) => setLaunchEndTick(ai, v),
    entries: timers,
  },
  {
    name: "setWormholeTargetUntil",
    key: "timers",
    index: 2,
    side: "engine",
    write: (ai, v) => setWormholeTargetUntil(ai, v),
    entries: timers,
  },
  {
    name: "setMaxEscorts",
    key: "gp",
    index: 1,
    side: "engine",
    write: (ai, v) => setMaxEscorts(ai, v),
    entries: (ai) => [null, maxEscorts(ai)],
  },
  {
    name: "setDockInstruction",
    key: "dock",
    index: 1,
    side: "engine",
    write: (ai, v) =>
      setDockInstruction(ai, {
        stage: v,
        matchRotation: 0,
        speed: 0,
        range: 0,
      }),
    entries: (ai) => [null, dockInstruction(ai)],
  },
  {
    name: "addDefenseTarget",
    key: "def",
    index: 0,
    side: "engine",
    write: (ai, v) => addDefenseTarget(ai, v, () => true),
    entries: (ai) => [defenseTargets(ai, () => true)],
  },
  {
    name: "setEcmDueTick",
    key: "msl",
    index: 0,
    side: "engine",
    write: (ai, v) => setEcmDueTick(ai, v),
    entries: msl,
  },
  {
    // Always true: the property below expects every engine-side write to
    // change its entries, and false is the entry's default.
    name: "setLaunchAdjust",
    key: "msl",
    index: 1,
    side: "engine",
    write: (ai) => setLaunchAdjust(ai, true),
    entries: msl,
  },
  {
    name: "setLastCommSent",
    key: "comm",
    index: 0,
    side: "script",
    write: (ai, v) => setLastCommSent(ai, v),
    entries: comm,
  },
  {
    name: "setLastCommHeard",
    key: "comm",
    index: 1,
    side: "script",
    write: (ai, v) => setLastCommHeard(ai, v),
    entries: comm,
  },
  {
    name: "setPlayerRoleKnown",
    key: "comm",
    index: 2,
    side: "script",
    write: (ai, v) => setPlayerRoleKnown(ai, v % 2 === 1),
    entries: comm,
  },
  {
    name: "setCargoDemand",
    key: "cd",
    index: 3,
    side: "script",
    write: (ai, v) => setCargoDemand(ai, "cargodemandpaid", v),
    entries: cd,
  },
  {
    name: "setCommsRole",
    key: "crp",
    index: 0,
    side: "script",
    write: (ai, v) => setCommsRole(ai, `role${String(v)}`),
    entries: crp,
  },
  {
    name: "setCommsPersonality",
    key: "crp",
    index: 1,
    side: "script",
    write: (ai, v) => setCommsPersonality(ai, `p${String(v)}`),
    entries: crp,
  },
  {
    name: "setPlayerRole",
    key: "prole",
    index: 0,
    side: "script",
    write: (ai, v) => setPlayerRole(ai, `role${String(v)}`),
    entries: (ai) => [playerRole(ai)],
  },
];
