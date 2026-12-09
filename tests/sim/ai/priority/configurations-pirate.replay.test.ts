// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The pirate configurations against the oracle (Phase 23.1 plan 23.1-11):
 * every recorded `eval` of a ported configuration over the pirate fixtures is
 * replayed from its recorded entry state (`./eval-replay.ts`) and compared
 * with the oracle's own record of it:
 *
 * - the draws in order;
 * - the actor's own parameter writes, and the writes on other ships (the
 *   group's `oolite_cargoDropped` reset), which the port makes through
 *   `writeShared`;
 * - the actor's own `oolite_intership` deletes the oracle recorded right
 *   after the eval;
 * - the ship sets (target, destination, desired range and speed) in order,
 *   the group leader sets (`appointGroupLeader`), the defense-target writes;
 * - the cache entries the walk's next behaviour eval found.
 *
 * Every expected value comes from the fixtures, recorded by running Oolite's
 * `oolite-priorityai.js` (pin 7437f22); none comes from running the port.
 *
 * The replay runs in Wegolite's frame and compares positions in Oolite's
 * (`./pirate-replay.ts`), so a port that confuses the frames fails.
 */

import { describe, expect, it } from "vitest";

import * as pirate from "../../../../src/sim/ai/priority/configurations-pirate.js";
import {
  addDefenseTarget,
  cargoDemand,
  defenseTargets,
  readSlot,
  removeDefenseTarget,
  setCachedPosition,
  setCargoDemand,
  writeSlot,
} from "../../../../src/sim/ai/priority/state.js";
import type { WaypointGeneratorName } from "../../../../src/sim/ai/priority/waypoints.js";
import type { AiComponent, AiContext } from "../../../../src/sim/ai/types.js";
import type { Vec3 } from "../../../../src/sim/math.js";
import { NO_ENTITY } from "../../../../src/sim/world/ids.js";
import type { EntityId } from "../../../../src/sim/world/ids.js";
import type { AiFixture } from "../../../oracles/ai/schema.js";
import {
  cacheWrites,
  decodeRecorded,
  evalsOf,
  expectedAfter,
  loadFixtures,
  nextBehaviourEval,
  parametersOf,
  recordedCache,
  treeForEntry,
} from "./eval-replay.js";
import type {
  EvalEntry,
  IndexedEval,
  OoliteValue,
  ReplayOptions,
} from "./eval-replay.js";
import {
  mirror,
  numberOrNull,
  pirateState,
  replayPirate,
} from "./pirate-replay.js";
import type { PirateReplay } from "./pirate-replay.js";
import { loadAiFixture, refId } from "./replay.js";
import type { ReplayCall } from "./replay.js";

/** A configuration under test, as the replay runs it. */
type Configuration = (ctx: AiContext) => void;

/** The fixture family that reaches the pirate configurations. */
const FAMILIES = ["pirate"] as const;

/** One row of the sweep: the configuration and the eval floor. */
interface Row {
  readonly name: string;
  /** The evals the fixtures hold today (Pitfall 2: may grow, never fall). */
  readonly atLeast: number;
}

/** Every ported pirate configuration with the eval count the fixtures hold. */
const ROWS: readonly Row[] = [
  { name: "configurationAcquireHostileCombatTarget", atLeast: 2 },
  { name: "configurationSelectPlanet", atLeast: 5 },
  { name: "configurationSelectWitchspaceDestinationInbound", atLeast: 1 },
  { name: "configurationSetDestinationToGroupLeader", atLeast: 11 },
  { name: "configurationSetDestinationToPirateLurk", atLeast: 6 },
  { name: "configurationSetDestinationToSelectedPlanet", atLeast: 2 },
  { name: "configurationSetDestinationToWaypoint", atLeast: 8 },
  { name: "configurationSetWaypoint", atLeast: 8 },
  { name: "configurationAppointGroupLeader", atLeast: 16 },
  { name: "configurationForgetCargoDemand", atLeast: 11 },
];

describe("every pirate configuration over the pirate fixtures", () => {
  const fixtures = loadFixtures(FAMILIES);

  it("should register each configuration under its Oolite name", () => {
    // Act / Assert
    expect(Object.keys(pirate.PIRATE_CONFIGURATIONS).sort()).toEqual(
      ROWS.map((r) => r.name).sort(),
    );
    expect(Object.isFrozen(pirate.PIRATE_CONFIGURATIONS)).toBe(true);
  });

  it.each(ROWS.map((r) => [r.name, r.atLeast] as const))(
    "should reproduce every recorded eval of %s (at least %i)",
    (name, atLeast) => {
      // Arrange
      const fn = registered(name);
      let compared = 0;
      const found: string[] = [];

      // Act
      for (const fixture of fixtures) {
        for (const at of evalsOf(fixture, name)) {
          compared += 1;
          found.push(...differences(fixture, at, fn));
        }
      }

      // Assert
      expect(found).toEqual([]);
      expect(compared).toBeGreaterThanOrEqual(atLeast);
    },
  );
});

describe("configurationForgetCargoDemand (:4794-4816)", () => {
  // repel-hostiles-after-demand: pirate 1 leads group 9 [1, 2] and forgets
  // its demand of 4 at tick 661; ship 4 (the victim) also runs a priority AI.
  const fixture = loadAiFixture("pirate/repel-hostiles-after-demand");
  const at = evalAt(fixture, "configurationForgetCargoDemand", 1, 661);

  it("should forget the demand, reset its own count and the member's through writeShared", () => {
    // Act
    const run = replay(fixture, at, pirate.configurationForgetCargoDemand);

    // Assert
    expect(ownCargo(run.ai)).toEqual({
      cargodemanded: -1,
      cargodemandmet: -1,
      cargoDropped: 0,
    });
    expect(crossShipWrites(run.calls)).toEqual(["2.cd.cargoDropped=0"]);
  });

  it("should write the other members in the group's order", () => {
    // Arrange: the victim 4 taken into the group, in two orders.
    const inOrder = (members: readonly EntityId[]): ReplayOptions => ({
      wrapView: (view) => ({
        ...view,
        groupMembers: (group) =>
          group === 9 ? members : view.groupMembers(group),
      }),
    });

    // Act
    const first = replay(fixture, at, pirate.configurationForgetCargoDemand, {
      ...inOrder([4, 1, 2]),
    });
    const second = replay(fixture, at, pirate.configurationForgetCargoDemand, {
      ...inOrder([2, 1, 4]),
    });

    // Assert
    expect(crossShipWrites(first.calls)).toEqual([
      "4.cd.cargoDropped=0",
      "2.cd.cargoDropped=0",
    ]);
    expect(crossShipWrites(second.calls)).toEqual([
      "2.cd.cargoDropped=0",
      "4.cd.cargoDropped=0",
    ]);
  });

  it("should skip a member without a started priority AI", () => {
    // Arrange
    const options: ReplayOptions = {
      wrapView: (view) => ({
        ...view,
        sharedParam: (id, key) =>
          id === 2 ? undefined : view.sharedParam(id, key),
      }),
    };

    // Act
    const run = replay(
      fixture,
      at,
      pirate.configurationForgetCargoDemand,
      options,
    );

    // Assert
    expect(crossShipWrites(run.calls)).toEqual([]);
    expect(ownCargo(run.ai).cargoDropped).toBe(0);
  });

  it("should forget the demand but keep its own count without a group (:4806)", () => {
    // Arrange
    const options: ReplayOptions = {
      wrapView: (view) => ({
        ...view,
        ship: (id) => {
          const ship = view.ship(id);
          return ship === undefined || id !== 1
            ? ship
            : { ...ship, groupId: NO_ENTITY };
        },
      }),
      arrange: (ai) => setCargoDemand(ai, "cargoDropped", 3),
    };

    // Act
    const run = replay(
      fixture,
      at,
      pirate.configurationForgetCargoDemand,
      options,
    );

    // Assert
    expect(ownCargo(run.ai)).toEqual({
      cargodemanded: -1,
      cargodemandmet: -1,
      cargoDropped: 3,
    });
    expect(crossShipWrites(run.calls)).toEqual([]);
  });

  it("should change nothing for a ship that demanded nothing (tick 61)", () => {
    // Arrange
    const quiet = evalAt(fixture, "configurationForgetCargoDemand", 1, 61);

    // Act
    const run = replay(fixture, quiet, pirate.configurationForgetCargoDemand, {
      arrange: (ai) => {
        setCargoDemand(ai, "cargodemandmet", 1);
        setCargoDemand(ai, "cargoDropped", 3);
      },
    });

    // Assert
    expect(ownCargo(run.ai)).toEqual({
      cargodemanded: -1,
      cargodemandmet: 1,
      cargoDropped: 3,
    });
    expect(crossShipWrites(run.calls)).toEqual([]);
  });
});

describe("configurationAcquireHostileCombatTarget (:4084-4148)", () => {
  // repel-hostiles-after-demand tick 772: pirate 1 drops its target #4,
  // which no longer attacks.
  const fixture = loadAiFixture("pirate/repel-hostiles-after-demand");
  const at = evalsOf(fixture, "configurationAcquireHostileCombatTarget")[0];

  it("should take dts[0] when a later defense target qualifies (Oolite's quirk)", () => {
    // Arrange: the idle ship 7 (no hostile target) first in the list, then
    // the hostile 5 brought within scanner range (4 km from pirate 1).
    if (at === undefined) throw new Error("no eval");
    const hostile = 5;
    const options: ReplayOptions = {
      wrapView: (view) => ({
        ...view,
        body: (id) => {
          const body = view.body(id);
          return id === hostile && body !== undefined
            ? { ...body, position: { x: 200000, y: 0, z: -5000 } }
            : body;
        },
      }),
      arrange: (ai) => {
        const live = (): boolean => true;
        for (const id of defenseTargets(ai, live)) {
          removeDefenseTarget(ai, id, live);
        }
        addDefenseTarget(ai, 7, live);
        addDefenseTarget(ai, hostile, live);
      },
    };

    // Act
    const run = replay(
      fixture,
      at,
      pirate.configurationAcquireHostileCombatTarget,
      options,
    );

    // Assert
    expect(replayedSets(run.calls).at(-1)).toBe("setTarget 7");
  });
});

describe("configurationSetDestinationToPirateLurk (:4556-4612)", () => {
  const fixture = loadAiFixture("pirate/lurk");
  const at = evalsOf(fixture, "configurationSetDestinationToPirateLurk")[0];

  it("should head for a lurk already chosen, without a draw or a new lurk", () => {
    // Arrange
    if (at === undefined) throw new Error("no eval");
    const lurk = [1000, 2000, -3000];

    // Act
    const run = replay(
      fixture,
      at,
      pirate.configurationSetDestinationToPirateLurk,
      {
        arrange: (ai) => {
          writeSlot(ai.params, "lurk", lurk);
        },
      },
    );

    // Assert
    expect(run.draws).toEqual([]);
    expect(readSlot(run.ai.params, "lurk")).toEqual(lurk);
    expect(replayedSets(run.calls).slice(0, 2)).toEqual([
      `setDestination ${JSON.stringify([1000, 2000, 3000])}`,
      "setDesiredRange 1000",
    ]);
  });
});

describe("configurationSetDestinationToPirateLurk on a lane (:4566-4581)", () => {
  // The lurk fixture's system: the planet at Oolite's (0, 0, 400000), radius
  // 20 km, the sun at (0, 0, -900000).
  const fixture = loadAiFixture("pirate/lurk");
  const at = evalsOf(fixture, "configurationSetDestinationToPirateLurk")[0];

  it("should lurk where it is on lane 1, short of the planet by Oolite's z, without a draw", () => {
    // Arrange: Oolite's (50000, 0, 350000), off lanes 2 and 3.
    if (at === undefined) throw new Error("no eval");
    const here = { x: 50000, y: 0, z: -350000 };
    const options: ReplayOptions = {
      wrapView: (view) => ({
        ...view,
        body: (id) => {
          const body = view.body(id);
          return id === at.entry.ship && body !== undefined
            ? { ...body, position: here }
            : body;
        },
      }),
      arrange: (ai) => {
        setCachedPosition(ai, here);
      },
    };

    // Act
    const run = replay(
      fixture,
      at,
      pirate.configurationSetDestinationToPirateLurk,
      options,
    );

    // Assert
    expect(run.draws).toEqual([]);
    expect(readSlot(run.ai.params, "lurk")).toEqual([50000, 0, -350000]);
  });
});

describe("configurationAppointGroupLeader (:4747-4767)", () => {
  // fighter-leader-dies tick 273: group 9 lost its leader.
  const fixture = loadAiFixture("pirate/fighter-leader-dies");
  const at = evalsOf(fixture, "configurationAppointGroupLeader").find(
    (e) => e.entry.tick === 273,
  );

  it("should prefer the first member with a hyperspace motor", () => {
    // Arrange
    if (at === undefined) throw new Error("no eval");
    const options: ReplayOptions = {
      wrapView: (view) => ({
        ...view,
        hyperspaceMotor: (id) => id === 2,
      }),
    };

    // Act
    const run = replay(
      fixture,
      at,
      pirate.configurationAppointGroupLeader,
      options,
    );

    // Assert: ships[0] first, then the jump-capable member.
    expect(replayedLeaders(run.calls)).toEqual(["9=3", "9=2"]);
  });

  // Plan 25-10: only the police script sets a leader role (:4761-4765).
  it.each([
    { id: "police/lost-leader", roles: ["2 police"] },
    { id: "police/lost-escort-leader", roles: ["3 police"] },
    { id: "hunter/lost-leader", roles: [] },
    { id: "pirate/fighter-leader-dies", roles: [] },
  ])(
    "should write the role $roles on the leader appointed in $id, as Oolite did",
    ({ id, roles }) => {
      // Arrange: the one eval that appoints a leader.
      const lost = loadAiFixture(id);
      const appointing = evalsOf(lost, "configurationAppointGroupLeader").find(
        (e) => e.entry.sets.some((s) => s.member === "leader"),
      );
      if (appointing === undefined) throw new Error("no appointment");

      // Act
      const run = replay(
        lost,
        appointing,
        pirate.configurationAppointGroupLeader,
        {
          arrange: (ai) => {
            writeSlot(ai.params, "tree", treeForEntry(appointing.entry));
          },
        },
      );

      // Assert
      expect(recordedRoles(appointing.entry)).toEqual(roles);
      expect(replayedRoles(run.calls)).toEqual(roles);
    },
  );

  it.each([
    { tree: "police", role: "police" },
    { tree: "police-station-patrol", role: "police-station-patrol" },
    { tree: "police-witchpoint-patrol", role: "police-witchpoint-patrol" },
  ])("should give the new leader of a $tree ship the role $role", (c) => {
    // Arrange: the pirates' lost leader, under a police tree.
    if (at === undefined) throw new Error("no eval");

    // Act
    const run = replay(fixture, at, pirate.configurationAppointGroupLeader, {
      arrange: (ai) => {
        writeSlot(ai.params, "tree", c.tree);
      },
    });

    // Assert: once, on the ship that stayed leader.
    expect(replayedLeaders(run.calls)).toEqual(["9=3"]);
    expect(replayedRoles(run.calls)).toEqual([`3 ${c.role}`]);
  });
});

describe("configurationSetWaypoint (:4693-4701)", () => {
  const fixture = loadAiFixture("pirate/interceptor-spacelane-patrol");
  const at = evalsOf(fixture, "configurationSetWaypoint")[0];

  it("should do nothing without a waypoint generator", () => {
    // Arrange
    if (at === undefined) throw new Error("no eval");

    // Act
    const run = replay(fixture, at, pirate.configurationSetWaypoint, {
      arrange: (ai) => {
        writeSlot(ai.params, "wpgen", null);
      },
    });

    // Assert
    expect(run.draws).toEqual([]);
    expect(replayedSets(run.calls)).toEqual([]);
  });
});

// Helpers

/** The actor's own `cd` entries a configuration changes. */
function ownCargo(ai: AiComponent): Record<string, number> {
  return {
    cargodemanded: cargoDemand(ai, "cargodemanded"),
    cargodemandmet: cargoDemand(ai, "cargodemandmet"),
    cargoDropped: cargoDemand(ai, "cargoDropped"),
  };
}

/** The actor's intership fields under Oolite's names; null when deleted. */
function ownIntership(ai: AiComponent): Record<string, number | null> {
  return {
    cargodemanded: numberOrNull(cargoDemand(ai, "cargodemanded")),
    cargodemandmet: numberOrNull(cargoDemand(ai, "cargodemandmet")),
  };
}

/**
 * `before` with the actor's own intership writes the oracle recorded right
 * after the eval applied (the entries that follow it before anything but
 * another write; a write without a value is a `delete`).
 */
function expectedIntership(
  fixture: AiFixture,
  at: IndexedEval,
  before: Record<string, number | null>,
): Record<string, number | null> {
  const next = { ...before };
  for (const e of fixture.trace.slice(at.index + 1)) {
    if (e.type === "param") continue;
    if (e.type !== "intership") break;
    if (e.ship !== at.entry.ship || e.by !== at.entry.ship) continue;
    if (!Object.hasOwn(next, e.key)) continue;
    const value = e.value;
    next[e.key] =
      value === undefined || value === null
        ? null
        : typeof value === "boolean"
          ? value
            ? 1
            : 0
          : typeof value === "number"
            ? value
            : null;
  }
  return next;
}

/** The eval with only the actor's own parameter writes. */
function ownWrites(entry: EvalEntry): EvalEntry {
  return {
    ...entry,
    params: entry.params.filter((p) => p.ship === entry.ship),
  };
}

/** The packed shared field of a recorded parameter written on another ship. */
const SHARED_PARAMETERS: Readonly<Record<string, string>> = {
  oolite_cargoDropped: "cd.cargoDropped",
};

/** The oracle's writes on other ships, in the replay's notation. */
function recordedCrossShip(entry: EvalEntry): string[] {
  return entry.params
    .filter((p) => p.ship !== entry.ship)
    .map(
      (p) =>
        `${String(p.ship)}.${SHARED_PARAMETERS[p.key] ?? p.key}=${JSON.stringify(p.value)}`,
    );
}

/** The replay's `writeShared` calls: `target.key.field=value`. */
function crossShipWrites(calls: readonly ReplayCall[]): string[] {
  return calls
    .filter((c) => c.member === "writeShared")
    .map(
      (c) =>
        `${String(c.args[1])}.${String(c.args[2])}.${String(c.args[3])}=${JSON.stringify(c.args[4])}`,
    );
}

/** The ship-set members a configuration writes, as the control names them. */
const SET_MEMBERS: Readonly<Record<string, string>> = {
  target: "setTarget",
  destination: "setDestination",
  desiredRange: "setDesiredRange",
  desiredSpeed: "setDesiredSpeed",
};

/**
 * The recorded ship sets of the actor, in order; a destination in Oolite's
 * frame. Other members (the `AIScriptWakeTime` a nested `shipTargetLost`
 * handler sets) are not the configuration's.
 */
function recordedSets(entry: EvalEntry): string[] {
  return entry.sets.flatMap((s) => {
    const member = SET_MEMBERS[s.member];
    if (member === undefined || s.on !== undefined) return [];
    const value =
      s.member === "target"
        ? String(refId(s.value))
        : JSON.stringify(decodeRecorded(s.value));
    return [`${member} ${value}`];
  });
}

/** The replay's ship sets in the same notation, a destination mirrored back. */
function replayedSets(calls: readonly ReplayCall[]): string[] {
  return calls.flatMap((c) => {
    const value = c.args[1];
    switch (c.member) {
      case "setTarget":
        return [`setTarget ${String(value)}`];
      case "setDestination": {
        const v = mirror(value as Vec3);
        return [`setDestination ${JSON.stringify([v.x, v.y, v.z])}`];
      }
      case "setDesiredRange":
      case "setDesiredSpeed":
        return [`${c.member} ${JSON.stringify(value)}`];
      default:
        return [];
    }
  });
}

/** The recorded group leader sets (`group.leader = ...`): `group=leader`. */
function recordedLeaders(entry: EvalEntry): string[] {
  return entry.sets.flatMap((s) => {
    if (s.member !== "leader" || s.on === undefined) return [];
    const match = /^group:(\d+)$/.exec(s.on);
    return [`${match?.[1] ?? s.on}=${String(refId(s.value))}`];
  });
}

/** The replay's `appointGroupLeader` calls in the same notation. */
function replayedLeaders(calls: readonly ReplayCall[]): string[] {
  return calls
    .filter((c) => c.member === "appointGroupLeader")
    .map((c) => `${String(c.args[1])}=${String(c.args[2])}`);
}

/** The primary roles the oracle wrote: `ship role`. */
function recordedRoles(entry: EvalEntry): string[] {
  return entry.sets.flatMap((s) =>
    s.member === "primaryRole" && typeof s.value === "string"
      ? [`${String(s.ship)} ${s.value}`]
      : [],
  );
}

/** The replay's `setPrimaryRole` calls in the same notation. */
function replayedRoles(calls: readonly ReplayCall[]): string[] {
  return calls
    .filter((c) => c.member === "setPrimaryRole")
    .map((c) => `${String(c.args[1])} ${String(c.args[2])}`);
}

/** The engine calls a configuration may make; any other recorded call is unported. */
const KNOWN_CALLS = new Set(["addDefenseTarget", "removeDefenseTarget"]);

/** `before` with the eval's recorded defense-target writes applied in order. */
function expectedDefense(
  before: readonly number[],
  entry: EvalEntry,
): number[] {
  let def = [...before];
  for (const call of entry.calls) {
    if (call.ship !== entry.ship) continue;
    const id = refId(call.args[0]);
    if (call.member === "addDefenseTarget" && !def.includes(id)) {
      def.push(id);
    } else if (call.member === "removeDefenseTarget") {
      def = def.filter((d) => d !== id);
    }
  }
  return def;
}

/** What one replay saw beyond the pirate replay's record. */
interface ConfigurationReplay extends PirateReplay<void> {
  readonly intershipBefore: Record<string, number | null>;
  readonly defenseBefore: readonly EntityId[];
}

/** `replayPirate` with the actor's intership and defense targets before the run. */
function replay(
  fixture: AiFixture,
  at: IndexedEval,
  fn: Configuration,
  options: ReplayOptions = {},
): ConfigurationReplay {
  let intershipBefore: Record<string, number | null> = {};
  let defenseBefore: readonly EntityId[] = [];
  const run = replayPirate(fixture, at, fn, {
    ...options,
    arrange: (ai) => {
      options.arrange?.(ai);
      intershipBefore = ownIntership(ai);
      defenseBefore = defenseTargets(ai, () => true);
    },
  });
  return { ...run, intershipBefore, defenseBefore };
}

/**
 * The waypoint generator each patrol fixture's interceptor script set
 * (`oolite-pirateInterceptorAI.js`: the station patrol for a
 * `pirate-aegis-raider`, else the spacelane patrol); Oolite keeps it in the
 * controller's closure, which the entry state does not record.
 */
const GENERATOR_OF: Readonly<Record<string, WaypointGeneratorName>> = {
  "pirate/interceptor-spacelane-patrol": "spacelanePatrol",
  "pirate/interceptor-patrol-over": "spacelanePatrol",
  "pirate/interceptor-station-patrol": "stationPatrol",
};

/** What differs between one replayed eval and the oracle's record, one line per difference. */
function differences(
  fixture: AiFixture,
  at: IndexedEval,
  fn: Configuration,
): string[] {
  const { entry } = at;
  const where = `${fixture.scenario.id} ${entry.fn} ship ${String(entry.ship)} tick ${String(entry.tick)}`;
  const generator = GENERATOR_OF[fixture.scenario.id];
  const run = replay(fixture, at, fn, {
    arrange: (ai) => {
      if (generator !== undefined) writeSlot(ai.params, "wpgen", generator);
    },
  });
  const after = pirateState(run.ai);
  const out: string[] = [];
  const compare = (what: string, got: unknown, want: unknown): void => {
    if (JSON.stringify(got) !== JSON.stringify(want)) {
      out.push(
        `${where}: ${what} ${JSON.stringify(got)} != ${JSON.stringify(want)}`,
      );
    }
  };
  compare("draws", run.draws, entry.draws);
  compare(
    "parameters",
    parametersOf(after),
    parametersOf(expectedAfter(run.pirateBefore, ownWrites(entry))),
  );
  compare(
    "writes on other ships",
    crossShipWrites(run.calls),
    recordedCrossShip(entry),
  );
  compare(
    "intership",
    ownIntership(run.ai),
    expectedIntership(fixture, at, run.intershipBefore),
  );
  compare("sets", replayedSets(run.calls), recordedSets(entry));
  compare("group leaders", replayedLeaders(run.calls), recordedLeaders(entry));
  compare(
    "defense targets",
    defenseTargets(run.ai, () => true),
    expectedDefense(run.defenseBefore, entry),
  );
  compare(
    "unported calls",
    entry.calls.filter((c) => !KNOWN_CALLS.has(c.member)).map((c) => c.member),
    [],
  );
  const later = nextBehaviourEval(fixture, at);
  if (later !== undefined) {
    const writes: Record<string, OoliteValue> = cacheWrites(
      run.pirateBefore,
      after,
    );
    compare("cache", writes, recordedCache(later, Object.keys(writes)));
  }
  return out;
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

/** The registered pirate configuration `name`; throws when it is not registered. */
function registered(name: string): Configuration {
  const found = Object.entries(pirate.PIRATE_CONFIGURATIONS).find(
    ([key]) => key === name,
  );
  if (found === undefined) throw new Error(`${name} is not registered`);
  return found[1];
}
