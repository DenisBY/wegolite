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
import { SCANNER_RANGE } from "../../../../src/sim/ai/priority/helpers.js";
import {
  cacheEntry,
  cargoDemand,
  defenseTargets,
  ltcacheEntry,
  readEntry,
  readSlot,
  setCachedPosition,
  setCargoDemand,
  writeSlot,
} from "../../../../src/sim/ai/priority/state.js";
import type { AiComponent, AiContext } from "../../../../src/sim/ai/types.js";
import type { Vec3 } from "../../../../src/sim/math.js";
import { NO_ENTITY } from "../../../../src/sim/world/ids.js";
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
import { fakeView, loadAiFixture, refId, swapRemoved } from "./replay.js";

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
 * The pirate cache entries a condition writes, its callees' included: the
 * oracle's next eval of the ship holds the entries as the outermost caller
 * left them, so a nested eval is compared on its own entries only.
 */
const PIRATE_CACHE_WRITERS: Readonly<Record<string, readonly string[]>> = {
  conditionCanScoopCargo: ["__cache.oolite_conditionCanScoopCargo"],
  conditionScannerContainsSalvageForGroup: [
    "__cache.oolite_conditionCanScoopCargo",
    "__ltcache.oolite_conditionScannerContainsSalvageForGroup",
  ],
  conditionScannerContainsSalvageForMe: [
    "__cache.oolite_conditionCanScoopCargo",
  ],
};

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
 * The groups the trace's `group` sets moved ships into before the eval (a
 * ship joining a target's group, `behaviourJoinTargetGroup`), by ship; the
 * fake view keeps the facts' groups (NO_ENTITY for a ship that left).
 */
function recordedGroups(
  fixture: AiFixture,
  at: IndexedEval,
): ReadonlyMap<EntityId, EntityId> {
  const out = new Map<EntityId, EntityId>();
  for (const e of fixture.trace.slice(0, at.index)) {
    if (e.type !== "set" || e.member !== "group" || e.on !== undefined) {
      continue;
    }
    const value = e.value;
    const ref =
      typeof value === "object" && value !== null && "ref" in value
        ? value.ref
        : undefined;
    const match = typeof ref === "string" ? /^group:(\d+)$/.exec(ref) : null;
    out.set(e.ship, match === null ? NO_ENTITY : Number(match[1]));
  }
  return out;
}

/**
 * `view` with the recorded group moves applied as `setGroup:` applies them
 * (`ShipEntity.m:5975-5989`), in the trace's order: a moved ship reads its
 * new group; it is swap-removed from the group it left, the one `view`
 * gives it, the list's last member taking its index (`removeShip:`,
 * `OOShipGroup.m:285`), and appended to its new group (`addShip:`). A ship
 * that left a group reads no owner, as `removeShip:` resets it
 * (`OOShipGroup.m:289-290`); a ship with no group keeps its owner, as
 * `[_group removeShip:self]` on a nil group does nothing (`ShipEntity.m:5981`).
 *
 * Residuals, met by no fixture (no recorded move takes a ship out of an
 * escort group, a group it leads, or its own escort group): the old mother's
 * `escortsOf` is not adjusted, which `removeShip:` would change; the old
 * group's leader is not cleared, which `setGroup:` does
 * (`ShipEntity.m:5979-5980`); and a founder whose group is its own escort
 * group is still removed from it, where `setGroup:` keeps it there
 * (`ShipEntity.m:5978`).
 */
function withRecordedGroups(
  view: WorldView,
  groups: ReadonlyMap<EntityId, EntityId>,
): WorldView {
  if (groups.size === 0) return view;
  /** The group `id` leaves for `to`, or NO_ENTITY when it leaves none. */
  const leftBy = (id: EntityId, to: EntityId): EntityId => {
    const from = view.ship(id)?.groupId ?? NO_ENTITY;
    return from === to ? NO_ENTITY : from;
  };
  return {
    ...view,
    ship: (id) => {
      const ship = view.ship(id);
      const group = groups.get(id);
      if (ship === undefined || group === undefined) return ship;
      const ownerId =
        leftBy(id, group) === NO_ENTITY ? ship.ownerId : NO_ENTITY;
      return { ...ship, groupId: group, ownerId };
    },
    groupMembers: (group) => {
      let members = view.groupMembers(group);
      for (const [id, to] of groups) {
        if (to === group) {
          if (!members.includes(id)) members = [...members, id];
        } else if (leftBy(id, to) === group) {
          members = swapRemoved(members, id);
        }
      }
      return [...members];
    },
  };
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

/**
 * The pirate cache entries the oracle wrote during `at`, as `next` found
 * them, restricted to the entries `at`'s condition writes.
 */
function recordedPirateCacheWrites(
  at: IndexedEval,
  next: EvalEntry,
): Record<string, OoliteValue> {
  const out: Record<string, OoliteValue> = {};
  const writes = PIRATE_CACHE_WRITERS[at.entry.fn] ?? [];
  for (const name of PIRATE_CACHE_KEYS) {
    if (!writes.includes(name)) continue;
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
  const groups = recordedGroups(fixture, at);
  let before: OoliteState = {};
  let defenseBefore: readonly EntityId[] = [];
  const run = replayRecorded(fixture, at, condition, {
    tree: "replay",
    arrange: (ai) => {
      before = pirateState(ai);
      defenseBefore = defenseTargets(ai, () => true);
    },
    wrapView: (fake): WorldView => {
      const view = withRecordedGroups(fake, groups);
      return {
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
      };
    },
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
  // The group reads in exact order: the view lists a group as Oolite's
  // `group.ships` array, swap-removed after a member's death
  // (`OOShipGroup.m:268-290`; plan 23.1-24).
  expect(
    "cargo scoop reads",
    scoops,
    recordedCallShips(entry, "hasEquipmentProviding", "EQ_CARGO_SCOOPS"),
  );
  expect(
    "damageAssessment reads",
    damage,
    recordedCallShips(entry, "damageAssessment"),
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

/** `oolite_flag_watchForCargo` as the eval's entry recorded it (a tree constant). */
function recordedWatchForCargo(at: IndexedEval): boolean {
  return at.entry.entry.parameters["oolite_flag_watchForCargo"] === true;
}

/** The first recorded eval of `fn` by `ship` at `tick` in `fixture`. */
function evalAt(
  fixture: AiFixture,
  fn: string,
  ship: number,
  tick: number,
): IndexedEval {
  const at = evalsOf(fixture, fn).find(
    (e) => e.entry.ship === ship && e.entry.tick === tick,
  );
  if (at === undefined) {
    throw new Error(
      `${fixture.scenario.id}: no ${fn} eval of ship ${String(ship)} at tick ${String(tick)}`,
    );
  }
  return at;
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
const ROWS: readonly Row[] = [
  row("conditionCombatOddsGood", 6),
  row("conditionCombatOddsExcellent", 5),
  row("conditionGroupAttritionReached", 22),
  row("conditionInCombatWithHostiles", 2),
  {
    name: "conditionCargoDemandsMet",
    atLeast: 38,
    condition: (at) => (ctx) =>
      pirate.cargoDemandsMet(ctx, recordedWatchForCargo(at)),
  },
  row("conditionGroupHasEnoughLoot", 20),
  row("conditionScannerContainsCleanShip", 2),
  row("conditionScannerContainsHunters", 42),
  row("conditionScannerContainsPirateLeader", 3),
  row("conditionScannerContainsPirateVictims", 11),
  row("conditionScannerContainsShipAttackingPirate", 8),
  row("conditionGroupIsSeparated", 16),
  row("conditionHasSelectedPlanet", 7),
  row("conditionInNovaSpace", 11),
  row("conditionNearDestination", 2),
  row("conditionCanScoopCargo", 30),
  row("conditionHasMothership", 14),
  row("conditionHasWaypoint", 10),
  row("conditionIsGroupLeader", 16),
  row("conditionScannerContainsSalvageForGroup", 31),
  row("conditionScannerContainsSalvageForMe", 4),
];

/** The scanner conditions (each walks the scan through `checkScannerWithPredicate`). */
const SCANNER_CONDITIONS = [
  "conditionScannerContainsCleanShip",
  "conditionScannerContainsHunters",
  "conditionScannerContainsPirateLeader",
  "conditionScannerContainsPirateVictims",
  "conditionScannerContainsShipAttackingPirate",
  "conditionScannerContainsSalvageForGroup",
  "conditionScannerContainsSalvageForMe",
] as const;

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

describe("the empty edge of the scanner conditions (AI-04)", () => {
  const fixtures = loadFixtures(FAMILIES);

  it.each(SCANNER_CONDITIONS.map((name) => [name]))(
    "should answer false on an empty scan, after the offset draw (%s, :705)",
    (name) => {
      // Arrange: a recorded eval of the condition, its scan emptied and its
      // ship without a target, so only the scan walk is left.
      const found = fixtures
        .map((fixture) => ({ fixture, at: evalsOf(fixture, name)[0] }))
        .find((f) => f.at !== undefined);
      if (found?.at === undefined) throw new Error(`no ${name} eval`);
      const { fixture, at } = found;

      // Act
      const run = replayRecorded(fixture, at, registered(name), {
        tree: "replay",
        arrange: (ai) => {
          writeSlot(ai.params, "scan", []);
        },
        wrapView: (view): WorldView => ({
          ...view,
          ship: (id) => {
            const ship = view.ship(id);
            return ship === undefined || id !== at.entry.ship
              ? ship
              : { ...ship, targetId: NO_ENTITY };
          },
        }),
      });

      // Assert: Oolite draws the offset even for an empty scan.
      expect(run.result).toBe(false);
      expect(run.draws).toHaveLength(1);
    },
  );
});

describe("conditionInCombatWithHostiles (pirate/repel-hostiles-after-demand, :1525-1570)", () => {
  it("should drop the unaggressive defense target mid-loop and find the aggressive one in range (tick 772)", () => {
    // Arrange: the leader's defense targets are #5 (aggressive, out of
    // range), #6 (aggressive, in range) and #7 (not aggressive); the walk runs
    // from the last.
    const fixture = loadAiFixture("pirate/repel-hostiles-after-demand");
    const at = evalAt(fixture, "conditionInCombatWithHostiles", 1, 772);
    let held: readonly EntityId[] = [];

    // Act
    const run = replayRecorded(
      fixture,
      at,
      registered("conditionInCombatWithHostiles"),
      {
        tree: "replay",
        arrange: (ai) => {
          held = defenseTargets(ai, () => true);
        },
      },
    );

    // Assert: the oracle's answer and its one removal.
    expect(at.entry.result).toBe(true);
    expect(recordedRemovals(at.entry)).toEqual([7]);
    expect(run.result).toBe(true);
    expect(held).toContain(7);
    expect(defenseTargets(run.ai, () => true)).not.toContain(7);
  });
});

describe("conditionCargoDemandsMet (:2028-2086)", () => {
  const fixture = loadAiFixture("pirate/repel-hostiles-after-demand");

  it("should answer true without oolite_flag_watchForCargo, as Oolite does after its log line (:2030-2034)", () => {
    // Arrange: an eval the oracle answered false with the flag set.
    const at = evalAt(fixture, "conditionCargoDemandsMet", 2, 61);

    // Act: the registered condition on the flagless replay tree.
    const run = replayRecorded(
      fixture,
      at,
      registered("conditionCargoDemandsMet"),
      { tree: "replay" },
    );

    // Assert
    expect(at.entry.result).toBe(false);
    expect(run.result).toBe(true);
  });

  it.each([
    [4, true],
    [3, false],
  ] as const)(
    "should mark the leader's demand of 4 met from another ship when %i was dropped (%s; :2045-2052, :2079-2082)",
    (dropped, met) => {
      // Arrange: ship 2's leader, ship 1, recorded a demand of 4 at tick 61
      // (the intership trace); ship 2 has seen `dropped` pods.
      const at = evalAt(fixture, "conditionCargoDemandsMet", 2, 61);

      // Act
      const run = replayRecorded(
        fixture,
        at,
        (ctx) => pirate.cargoDemandsMet(ctx, true),
        {
          tree: "replay",
          arrange: (ai) => {
            setCargoDemand(ai, "cargoDropped", dropped);
          },
        },
      );

      // Assert: the write goes to the recorder through the closed write.
      expect(run.result).toBe(met);
      expect(run.calls.filter((c) => c.member === "writeShared")).toEqual(
        met
          ? [
              {
                member: "writeShared",
                args: [2, 1, "cd", "cargodemandmet", true],
              },
            ]
          : [],
      );
    },
  );

  it.each([
    [4, true],
    [3, false],
  ] as const)(
    "should mark its own demand of 4 met when it leads and %i was dropped (%s)",
    (dropped, met) => {
      // Arrange: ship 1 leads the group; its demand is set to 4 and its own
      // dropped record to `dropped`.
      const at = evalAt(fixture, "conditionCargoDemandsMet", 1, 772);

      // Act
      const run = replayRecorded(
        fixture,
        at,
        (ctx) => pirate.cargoDemandsMet(ctx, true),
        {
          tree: "replay",
          arrange: (ai) => {
            setCargoDemand(ai, "cargodemanded", 4);
            setCargoDemand(ai, "cargodemandmet", -1);
            setCargoDemand(ai, "cargoDropped", dropped);
          },
        },
      );

      // Assert: the own field, no cross-ship write.
      expect(run.result).toBe(met);
      expect(cargoDemand(run.ai, "cargodemandmet")).toBe(met ? 1 : -1);
      expect(run.calls.filter((c) => c.member === "writeShared")).toEqual([]);
    },
  );
});

describe("the order of the group reads where no ship left", () => {
  it("should read the group's scoops and supplies from the last ship to the first (pirate/fighter-follow-leader, :2105-2113)", () => {
    // Arrange: group [1, 2, 3], nobody lost; the oracle's reads in order.
    const fixture = loadAiFixture("pirate/fighter-follow-leader");
    const at = evalAt(fixture, "conditionGroupHasEnoughLoot", 1, 61);
    const reads: string[] = [];

    // Act
    replayRecorded(fixture, at, registered("conditionGroupHasEnoughLoot"), {
      tree: "replay",
      wrapView: (view): WorldView => ({
        ...view,
        equipment: (id, key) => {
          reads.push(`${JSON.stringify(key)} ${String(id)}`);
          return view.equipment(id, key);
        },
        damageAssessment: (id) => {
          reads.push(`damageAssessment ${String(id)}`);
          return view.damageAssessment(id);
        },
      }),
    });

    // Assert
    expect(reads).toEqual(
      at.entry.calls.map((c) =>
        c.member === "hasEquipmentProviding"
          ? `${JSON.stringify(c.args[0])} ${String(c.ship)}`
          : `${c.member} ${String(c.ship)}`,
      ),
    );
    expect(reads).toHaveLength(6);
  });
});

describe("withRecordedGroups, a recorded group move (setGroup:, ShipEntity.m:5975-5989)", () => {
  // Today the override never runs in a replay: the one fixture with a
  // recorded move, pirate/fighter-join-target-group, moves a groupless ship
  // and no replay opens it (R14-M2). These cases apply a move, in the map
  // shape `recordedGroups` returns for a trace `set` of `group`, to real
  // fixtures. Group 42 is a group id no group of either fixture has.
  const MOVED_TO = 42;

  // pirate/fighter-leader-dies at tick 100, before the leader's death:
  // ship #1 moves out of the three-ship facts group 9 ([1, 2, 3]) into
  // group 42, so its slot takes the last member (OOShipGroup.m:285).
  it("should swap the moved ship out of its facts group and append it to the new one", () => {
    // Arrange
    const fake = fakeView(loadAiFixture("pirate/fighter-leader-dies"), 100);

    // Act
    const view = withRecordedGroups(fake, new Map([[1, MOVED_TO]]));

    // Assert
    expect(view.groupMembers(9)).toEqual([3, 2]);
    expect(view.groupMembers(MOVED_TO)).toEqual([1]);
    expect(view.ship(1)?.groupId).toBe(MOVED_TO);
  });

  // escort/mother-attacked at tick 0: escort #2 of mother #1 (escort group
  // [1, 2, 3]) moves into group 42, so removeShip: resets its owner
  // (OOShipGroup.m:289-290).
  it("should clear the owner of an escort that leaves its mother's group", () => {
    // Arrange
    const fake = fakeView(loadAiFixture("escort/mother-attacked"), 0);

    // Act
    const view = withRecordedGroups(fake, new Map([[2, MOVED_TO]]));

    // Assert
    expect(fake.ship(2)?.ownerId).toBe(1);
    expect(view.ship(2)?.ownerId).toBe(NO_ENTITY);
    expect(view.ship(2)?.groupId).toBe(MOVED_TO);
    expect(view.groupMembers(1)).toEqual([1, 3]);
  });
});

describe("conditionScannerContainsShipAttackingPirate (:2379-2384)", () => {
  // Every recorded eval answers false (the interceptors' scans hold no
  // attacker), so the true branch is a backstop over a recorded entry: ship
  // 2 of pirate/interceptor-patrol-over scans ship 3, made to target `target`
  // with or without a hostile target.
  const fixture = loadAiFixture("pirate/interceptor-patrol-over");
  const at = evalAt(
    fixture,
    "conditionScannerContainsShipAttackingPirate",
    2,
    61,
  );

  const scanFor = (target: EntityId, hostile: boolean) =>
    replayRecorded(
      fixture,
      at,
      registered("conditionScannerContainsShipAttackingPirate"),
      {
        tree: "replay",
        arrange: (ai) => {
          writeSlot(ai.params, "scan", [3]);
        },
        wrapView: (view): WorldView => ({
          ...view,
          ship: (id) => {
            const ship = view.ship(id);
            return ship === undefined || id !== 3
              ? ship
              : { ...ship, targetId: target };
          },
          hasHostileTarget: (id) => (id === 3 ? hostile : false),
        }),
      },
    );

  it.each([
    ["a pirate with a hostile target", 1, true, true],
    ["a pirate without a hostile target", 1, false, false],
    ["the station, not a pirate", 100, true, false],
  ] as const)(
    "should find a ship attacking %s: %s",
    (_what, target, hostile, found) => {
      // Act
      const run = scanFor(target, hostile);

      // Assert: one offset draw either way; the match is kept.
      expect(run.result).toBe(found);
      expect(run.draws).toHaveLength(1);
      expect(readEntry(run.ai, "scanResultSpecific")).toBe(
        found ? 3 : NO_ENTITY,
      );
    },
  );
});

describe("conditionInCombatWithHostiles, the false branch (:1566-1569)", () => {
  it("should delete its own cargodemandpaid when nobody fights an aggressive ship", () => {
    // Arrange: the tick-772 entry of pirate/repel-hostiles-after-demand with
    // no hostile target anywhere, so no ship is aggressive or fighting; the
    // ship's own demand marked paid.
    const fixture = loadAiFixture("pirate/repel-hostiles-after-demand");
    const at = evalAt(fixture, "conditionInCombatWithHostiles", 1, 772);

    // Act
    const run = replayRecorded(
      fixture,
      at,
      registered("conditionInCombatWithHostiles"),
      {
        tree: "replay",
        arrange: (ai) => {
          setCargoDemand(ai, "cargodemandpaid", 1);
        },
        wrapView: (view): WorldView => ({
          ...view,
          hasHostileTarget: () => false,
        }),
      },
    );

    // Assert: false, every defense target dropped, the demand unpaid.
    expect(run.result).toBe(false);
    expect(defenseTargets(run.ai, () => true)).toEqual([]);
    expect(cargoDemand(run.ai, "cargodemandpaid")).toBe(-1);
  });
});

/** `view` with `ship`'s view replaced by `change(ship view)`. */
function withShip(
  view: WorldView,
  ship: EntityId,
  change: (s: ShipView) => ShipView,
): WorldView {
  return {
    ...view,
    ship: (id) => {
      const found = view.ship(id);
      return found === undefined || id !== ship ? found : change(found);
    },
  };
}

describe("the no-group branches (:1840-1844, :2583, :2673-2676)", () => {
  // pirate/fighter-follow-leader: every ship flies in group [1, 2, 3]; here
  // the evaluating ship is taken out of it.
  const fixture = loadAiFixture("pirate/fighter-follow-leader");

  it.each([
    ["conditionGroupIsSeparated", false],
    ["conditionHasMothership", false],
    ["conditionIsGroupLeader", true],
  ] as const)("should answer %s without a group: %s", (name, answer) => {
    // Arrange
    const at = evalsOf(fixture, name)[0];
    if (at === undefined) throw new Error(`no ${name} eval`);
    const ship = at.entry.ship;

    // Act
    const run = replayRecorded(fixture, at, registered(name), {
      tree: "replay",
      wrapView: (view) =>
        withShip(view, ship, (s) => ({ ...s, groupId: NO_ENTITY })),
    });

    // Assert
    expect(run.result).toBe(answer);
    expect(run.draws).toEqual([]);
  });
});

describe("conditionInNovaSpace (:1925-1928, E-323)", () => {
  it("should answer false: no system goes nova", () => {
    // Arrange
    const fixture = loadAiFixture("pirate/fighter-follow-leader");
    const at = evalsOf(fixture, "conditionInNovaSpace")[0];
    if (at === undefined) throw new Error("no conditionInNovaSpace eval");

    // Act
    const run = replayRecorded(
      fixture,
      at,
      registered("conditionInNovaSpace"),
      {
        tree: "replay",
      },
    );

    // Assert
    expect(run.result).toBe(false);
  });
});

describe("conditionHasSelectedPlanet and conditionHasWaypoint (:1867-1876, :2633-2636)", () => {
  const fixture = loadAiFixture("pirate/enough-loot-planet");

  it("should forget a selected planet that is not a planet and answer false", () => {
    // Arrange: the selected planet is the main station, #100.
    const at = evalsOf(fixture, "conditionHasSelectedPlanet")[0];
    if (at === undefined) throw new Error("no conditionHasSelectedPlanet eval");

    // Act
    const run = replayRecorded(
      fixture,
      at,
      registered("conditionHasSelectedPlanet"),
      {
        tree: "replay",
        arrange: (ai) => {
          writeSlot(ai.params, "pln", 100);
        },
      },
    );

    // Assert
    expect(fixture.facts.stations.map((st) => st.id)).toContain(100);
    expect(run.result).toBe(false);
    expect(readSlot(run.ai.params, "pln")).toBeNull();
  });

  it("should forget a restored NO_ENTITY selection and answer false (review fix F2)", () => {
    // Arrange: a saved world's params cross the IndexedDB boundary, and the
    // `pln` slot decodes any finite number, so a restored 0 (NO_ENTITY) is
    // possible. No writer stores 0: it names no entity, as Oolite's null does,
    // so the selection is forgotten and the answer is false, which lets
    // `templateReturnToBaseOrPlanet` reach `configurationSelectPlanet`.
    const at = evalsOf(fixture, "conditionHasSelectedPlanet")[0];
    if (at === undefined) throw new Error("no conditionHasSelectedPlanet eval");

    // Act
    const run = replayRecorded(
      fixture,
      at,
      registered("conditionHasSelectedPlanet"),
      {
        tree: "replay",
        arrange: (ai) => {
          writeSlot(ai.params, "pln", NO_ENTITY);
        },
      },
    );

    // Assert
    expect(run.result).toBe(false);
    expect(readSlot(run.ai.params, "pln")).toBeNull();
  });

  it("should answer true with a waypoint set", () => {
    // Arrange: every recorded eval answers false (no waypoint).
    const source = loadAiFixture("pirate/interceptor-patrol-over");
    const at = evalsOf(source, "conditionHasWaypoint")[0];
    if (at === undefined) throw new Error("no conditionHasWaypoint eval");

    // Act
    const run = replayRecorded(source, at, registered("conditionHasWaypoint"), {
      tree: "replay",
      arrange: (ai) => {
        writeSlot(ai.params, "wpcur", [1000, 0, 0, 500]);
      },
    });

    // Assert
    expect(run.result).toBe(true);
  });
});

describe("conditionGroupIsSeparated against the leader's distance (:1855-1863)", () => {
  // pirate/fighter-follow-leader, ship 2 behind leader 1.
  const fixture = loadAiFixture("pirate/fighter-follow-leader");

  it.each([
    [SCANNER_RANGE - 1, false],
    [SCANNER_RANGE + 1, true],
  ] as const)(
    "should be separated from a ship leader %i m away: %s",
    (gap, separated) => {
      // Arrange: ship 2 placed `gap` metres from its leader.
      const at = evalsOf(fixture, "conditionGroupIsSeparated").find(
        (e) => e.entry.ship === 2,
      );
      if (at === undefined) throw new Error("no eval of ship 2");

      // Act
      const run = replayRecorded(
        fixture,
        at,
        registered("conditionGroupIsSeparated"),
        {
          tree: "replay",
          arrange: (ai) => {
            setCachedPosition(ai, { x: 0, y: 0, z: 0 });
          },
          wrapView: (view) => ({
            ...view,
            body: (id) => {
              const body = view.body(id);
              return body === undefined || id !== 1
                ? body
                : { ...body, position: { x: gap, y: 0, z: 0 } };
            },
          }),
        },
      );

      // Assert
      expect(run.result).toBe(separated);
    },
  );
});
