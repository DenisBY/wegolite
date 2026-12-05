// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The pirate conditions against the oracle (Phase 23.1 plan 23.1-09): every
 * recorded `eval` of a ported condition over the pirate fixtures is replayed
 * from its recorded entry state (`./eval-replay.ts`) and compared with the
 * oracle's own record of it:
 *
 * - the result (a recorded `undefined` or `null`, Oolite's bare `return;` or
 *   a falsy `&&` chain, is the walk's false);
 * - the draws in order;
 * - the engine reads the oracle recorded: `threatAssessment` (ship and
 *   `full`), `hasEquipmentProviding("EQ_CARGO_SCOOPS")` (which ship, in
 *   Oolite's order), `damageAssessment` (which ships; see `differences`) and
 *   `removeDefenseTarget` (which ships);
 * - the comms and target writes, the parameter writes;
 * - the cache entries: the ones the walk's next behaviour eval found, and,
 *   both ways, the pirate caches (`__cache.oolite_conditionCanScoopCargo`,
 *   `__ltcache.oolite_conditionScannerContainsSalvageForGroup`) against the
 *   ship's next recorded eval at the tick.
 *
 * Every expected value comes from the fixtures, recorded by running Oolite's
 * `oolite-priorityai.js` (pin 7437f22); none comes from running the port. No
 * pirate tree is ported yet (plan 23.1-15), so every entry runs on the
 * constant-free replay tree; the one condition that reads a tree flag,
 * `conditionCargoDemandsMet` (`oolite_flag_watchForCargo`, `:2030`), is
 * replayed through `cargoDemandsMet` with the flag the entry recorded.
 */

import { describe, expect, it } from "vitest";

import * as pirate from "../../../../src/sim/ai/priority/conditions-pirate.js";
import {
  cacheEntry,
  defenseTargets,
  ltcacheEntry,
  readEntry,
  readSlot,
} from "../../../../src/sim/ai/priority/state.js";
import type { AiComponent, AiContext } from "../../../../src/sim/ai/types.js";
import type { Vec3 } from "../../../../src/sim/math.js";
import type { EntityId } from "../../../../src/sim/world/ids.js";
import type { ShipView, WorldView } from "../../../../src/sim/world/view.js";
import type { AiFixture } from "../../../oracles/ai/schema.js";
import {
  cacheWrites,
  decodeRecorded,
  evalsOf,
  expectedAfter,
  loadFixtures,
  nextBehaviourEval,
  oolitePark,
  parametersOf,
  recordedCache,
  recordedControlCalls,
  recordedThreatReads,
  replayRecorded,
  replayedControlCalls,
} from "./eval-replay.js";
import type {
  EvalEntry,
  IndexedEval,
  OoliteState,
  OoliteValue,
} from "./eval-replay.js";
import { refId } from "./replay.js";

/** A condition under test, as the replay runs it. */
export type Condition = (ctx: AiContext) => boolean;

/** The fixture family that reaches the pirate conditions. */
const FAMILIES = ["pirate"] as const;

/** The pirate caches, compared both ways. */
const PIRATE_CACHE_KEYS = [
  "__cache.oolite_conditionCanScoopCargo",
  "__ltcache.oolite_conditionScannerContainsSalvageForGroup",
] as const;

/**
 * The conditions a condition calls (each records its own nested eval, at the
 * start of the call, before the caller's writes): the next eval of the ship
 * that is one of these is not the state after the caller.
 */
const NESTED: Readonly<Record<string, readonly string[]>> = {
  conditionGroupHasEnoughLoot: [
    "conditionGroupAttritionReached",
    "conditionGroupSuppliesLow",
  ],
  conditionScannerContainsSalvageForGroup: ["conditionCanScoopCargo"],
  conditionScannerContainsSalvageForMe: ["conditionCanScoopCargo"],
};

function ref(id: number): number | null {
  return id === 0 ? null : id;
}

function flagOrNull(value: number): boolean | null {
  return value === -1 ? null : value === 1;
}

function numberOrNull(value: number): number | null {
  return value === -1 ? null : value;
}

/** `oolitePark` with the pirate parameters and caches, under Oolite's names. */
function pirateState(ai: AiComponent): OoliteState {
  return {
    ...oolitePark(ai),
    oolite_groupPower: numberOrNull(readEntry(ai, "groupPower")),
    oolite_cargoDropped: numberOrNull(readEntry(ai, "cargoDropped")),
    oolite_lastPirateVictim: ref(readEntry(ai, "lastPirateVictim")),
    oolite_selectedPlanet: ref(readSlot(ai.params, "pln") ?? 0),
    "__cache.oolite_conditionCanScoopCargo": flagOrNull(
      cacheEntry(ai, "conditionCanScoopCargo"),
    ),
    "__ltcache.oolite_conditionScannerContainsSalvageForGroup": numberOrNull(
      ltcacheEntry(ai, "conditionScannerContainsSalvageForGroup"),
    ),
  };
}

/** The walk's reading of a recorded result: `undefined` and `null` are false. */
function recordedResult(entry: EvalEntry): unknown {
  return entry.result ?? false;
}

/** The ships a recorded eval's engine call `member` was made on, in order. */
function recordedCallShips(
  entry: EvalEntry,
  member: string,
  arg?: string,
): EntityId[] {
  return entry.calls
    .filter(
      (c) => c.member === member && (arg === undefined || c.args[0] === arg),
    )
    .map((c) => c.ship);
}

/** The defense targets the eval removed (`removeDefenseTarget`), ascending. */
function recordedRemovals(entry: EvalEntry): EntityId[] {
  return entry.calls
    .filter((c) => c.member === "removeDefenseTarget" && c.ship === entry.ship)
    .map((c) => refId(c.args[0]))
    .sort((a, b) => a - b);
}

/**
 * The ship's `destination` and `desiredRange` as the configurations before
 * the eval set them (the trace's `set` entries); undefined for one never set.
 */
function recordedNavigation(
  fixture: AiFixture,
  at: IndexedEval,
): { destination?: Vec3; desiredRange?: number } {
  const out: { destination?: Vec3; desiredRange?: number } = {};
  for (const e of fixture.trace.slice(0, at.index)) {
    if (e.type !== "set" || e.ship !== at.entry.ship || e.on !== undefined) {
      continue;
    }
    if (e.member === "destination") {
      const value = e.value;
      if (typeof value === "object" && value !== null && "v" in value) {
        const [x = 0, y = 0, z = 0] = value.v;
        out.destination = { x, y, z };
      }
    } else if (e.member === "desiredRange" && typeof e.value === "number") {
      out.desiredRange = e.value;
    }
  }
  return out;
}

/**
 * The ship's next recorded eval at the same tick, before its next wake, that
 * is not a call nested in `at` (`NESTED`): its entry holds the caches as `at`
 * left them.
 */
function nextEvalOfShip(
  fixture: AiFixture,
  at: IndexedEval,
): EvalEntry | undefined {
  const nested = NESTED[at.entry.fn] ?? [];
  for (const e of fixture.trace.slice(at.index + 1)) {
    if (e.type === "wake" && e.ship === at.entry.ship) return undefined;
    if (e.type === "eval" && e.ship === at.entry.ship) {
      if (e.tick !== at.entry.tick) return undefined;
      if (!nested.includes(e.fn)) return e;
    }
  }
  return undefined;
}

/** The pirate cache entries the oracle wrote during `at`, as `next` found them. */
function recordedPirateCacheWrites(
  at: IndexedEval,
  next: EvalEntry,
): Record<string, OoliteValue> {
  const out: Record<string, OoliteValue> = {};
  for (const name of PIRATE_CACHE_KEYS) {
    const [store, key = ""] = name.split(".");
    const source = (e: EvalEntry) =>
      store === "__cache" ? e.entry.cache : e.entry.ltcache;
    const before = source(at.entry)[key];
    const after = source(next)[key];
    if (JSON.stringify(before) !== JSON.stringify(after)) {
      out[name] = after === undefined ? null : decodeRecorded(after);
    }
  }
  return out;
}

/** What differs between one replayed eval and the oracle's record, one line per difference. */
export function differences(
  fixture: AiFixture,
  at: IndexedEval,
  condition: Condition,
): string[] {
  const { entry } = at;
  const where = `${fixture.scenario.id} ${entry.fn} ship ${String(entry.ship)} tick ${String(entry.tick)}`;
  const scoops: EntityId[] = [];
  const damage: EntityId[] = [];
  const navigation = recordedNavigation(fixture, at);
  let before: OoliteState = {};
  let defenseBefore: readonly EntityId[] = [];
  const run = replayRecorded(fixture, at, condition, {
    tree: "replay",
    arrange: (ai) => {
      before = pirateState(ai);
      defenseBefore = defenseTargets(ai, () => true);
    },
    wrapView: (view): WorldView => ({
      ...view,
      ship: (id): ShipView | undefined => {
        const ship = view.ship(id);
        if (ship === undefined || id !== entry.ship) return ship;
        return { ...ship, ...navigation };
      },
      equipment: (id, key) => {
        if (key === "EQ_CARGO_SCOOPS") scoops.push(id);
        return view.equipment(id, key);
      },
      damageAssessment: (id) => {
        damage.push(id);
        return view.damageAssessment(id);
      },
    }),
  });
  const after = pirateState(run.ai);
  const defenseAfter = defenseTargets(run.ai, () => true);
  const out: string[] = [];
  const expect = (what: string, got: unknown, want: unknown): void => {
    if (JSON.stringify(got) !== JSON.stringify(want)) {
      out.push(
        `${where}: ${what} ${JSON.stringify(got)} != ${JSON.stringify(want)}`,
      );
    }
  };
  expect("result", run.result, recordedResult(entry));
  expect("draws", run.draws, entry.draws);
  expect("threat reads", run.threatReads, recordedThreatReads(entry));
  expect(
    "cargo scoop reads",
    scoops,
    recordedCallShips(entry, "hasEquipmentProviding", "EQ_CARGO_SCOOPS"),
  );
  // As in the supplies replay (plan 23.1-07): a pure read's order is not
  // observable, and after a member's death Oolite's `group.ships` holds the
  // swap-removed order (`OOShipGroup.m:268-290`) where the view lists
  // ascending ids (todo 2026-12-05-group-member-order-after-removal.md).
  expect(
    "damageAssessment reads",
    [...damage].sort((a, b) => a - b),
    recordedCallShips(entry, "damageAssessment").sort((a, b) => a - b),
  );
  expect(
    "defense targets removed",
    defenseBefore
      .filter((id) => !defenseAfter.includes(id))
      .sort((a, b) => a - b),
    recordedRemovals(entry),
  );
  expect(
    "control calls",
    replayedControlCalls(run.calls),
    recordedControlCalls(entry),
  );
  expect(
    "parameters",
    parametersOf(after),
    parametersOf(expectedAfter(before, entry)),
  );
  const writes = cacheWrites(before, after);
  const later = nextBehaviourEval(fixture, at);
  if (later !== undefined) {
    expect("cache", writes, recordedCache(later, Object.keys(writes)));
  }
  const next = nextEvalOfShip(fixture, at);
  if (next !== undefined) {
    const pirateWrites = Object.fromEntries(
      Object.entries(writes).filter(([name]) =>
        (PIRATE_CACHE_KEYS as readonly string[]).includes(name),
      ),
    );
    expect(
      "pirate cache writes",
      pirateWrites,
      recordedPirateCacheWrites(at, next),
    );
  }
  return out;
}

/** The registered pirate condition `name`; throws when it is not registered. */
function registered(name: string): Condition {
  const found = Object.entries(pirate.PIRATE_CONDITIONS).find(
    ([key]) => key === name,
  );
  if (found === undefined) throw new Error(`${name} is not registered`);
  return found[1];
}

/** One row of the sweep: the condition, the eval floor and how an eval runs it. */
interface Row {
  readonly name: string;
  /** The evals the fixtures hold today (Pitfall 2: may grow, never fall). */
  readonly atLeast: number;
  readonly condition: (at: IndexedEval) => Condition;
}

/** A row that runs the registered condition. */
function row(name: string, atLeast: number): Row {
  return { name, atLeast, condition: () => registered(name) };
}

/** Every ported pirate condition with the eval count the fixtures hold. */
const ROWS: readonly Row[] = [row("conditionScannerContainsPirateVictims", 11)];

describe("every pirate condition over the pirate fixtures", () => {
  const fixtures = loadFixtures(FAMILIES);

  it("should register each condition under its Oolite name", () => {
    // Act / Assert
    expect(Object.keys(pirate.PIRATE_CONDITIONS).sort()).toEqual(
      ROWS.map((r) => r.name).sort(),
    );
    expect(Object.isFrozen(pirate.PIRATE_CONDITIONS)).toBe(true);
  });

  it.each(ROWS.map((r) => [r.name, r.atLeast, r] as const))(
    "should reproduce every recorded %s eval (at least %i)",
    (name, atLeast, r) => {
      // Act
      let compared = 0;
      const found: string[] = [];
      for (const fixture of fixtures) {
        for (const at of evalsOf(fixture, name)) {
          compared += 1;
          found.push(...differences(fixture, at, r.condition(at)));
        }
      }

      // Assert
      expect(found).toEqual([]);
      expect(compared).toBeGreaterThanOrEqual(atLeast);
    },
  );
});
