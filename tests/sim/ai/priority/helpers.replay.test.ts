// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The priority AI's engine helpers against the oracle (Phase 23 plan 23-12).
 *
 * A helper has no `eval` entry of its own (the recorder logs conditions,
 * configurations, behaviours and responses), so each is replayed where the
 * oracle recorded its effect: the long-term cache entry it wrote (seen in the
 * next eval's entry), the draws and intership writes of a ship's start, the
 * result of a station condition that is the helper and a distance, the draw
 * of the response that called it. The expected values come from the
 * fixtures. Helpers no fixture reaches are pinned by cases whose expected
 * values are read off Oolite's source lines, each naming why no fixture
 * reaches it (listed for plan 23-25's manifest).
 */

import { describe, expect, it } from "vitest";

import { distance } from "../../../../src/sim/ai/priority/engine.js";
import {
  SCANNER_RANGE,
  allied,
  cruiseSpeed,
  fineThreshold,
  friendlyStation,
  hostileStation,
  ignorePlayerFriendlyFire,
  isAggressive,
  isEscaping,
  isFighting,
  playerRoleAssessment,
  respondToThargoids,
  shipInRoleCategory,
} from "../../../../src/sim/ai/priority/helpers.js";
import {
  addDefenseTarget,
  defenseTargets,
  ltcacheEntry,
  playerRole,
  playerRoleKnown,
  readEntry,
  setPlayerRole,
} from "../../../../src/sim/ai/priority/state.js";
import type { AiComponent, AiContext } from "../../../../src/sim/ai/types.js";
import type { EntityId } from "../../../../src/sim/world/ids.js";
import type { ShipControl } from "../../../../src/sim/world/control.js";
import type { AiFixture } from "../../../oracles/ai/schema.js";
import {
  decodeRecorded,
  evalsOf,
  loadFixtures,
  replayRecorded,
} from "./eval-replay.js";
import type { EvalEntry, IndexedEval } from "./eval-replay.js";
import {
  fakeView,
  loadAiFixture,
  recordingControl,
  replayEval,
  scriptedRandom,
  startedComponent,
} from "./replay.js";

const FAMILIES = ["core", "trader", "escort", "group"] as const;
const FIXTURES = loadFixtures(FAMILIES);

describe("cruiseSpeed (:729-778)", () => {
  it("should write the long-term cruise speed the next eval found, for every recorded first write", () => {
    // Arrange
    const writes = ltcacheFirstWrites(FIXTURES, "oolite_cruiseSpeed");

    // Act
    const replayed = writes.map(
      ({ fixture, at }) =>
        replayRecorded(fixture, at, (ctx) => cruiseSpeed(ctx)).result,
    );

    // Assert
    expect(replayed).toEqual(writes.map((w) => w.value));
    expect(writes.length).toBeGreaterThanOrEqual(2);
  });

  it("should cruise a grouped mother at 0.8 of its top speed when no ship of its group is slower (escort/formation)", () => {
    // Arrange: no fixture records a grouped cruise speed. The trader (350
    // m/s) founded its escort group with two 370 m/s escorts: grouped, and
    // neither loop (:744-770) finds a ship under 0.8 x 350 = 280.
    const fixture = loadAiFixture("escort/formation");

    // Act
    const run = replayEval(
      fixture,
      { kind: "point", ship: 1, tick: 31 },
      (ctx) => cruiseSpeed(ctx),
    );

    // Assert
    expect(run.result).toBe(280);
    expect(ltcacheEntry(run.ai, "cruiseSpeed")).toBe(280);
  });

  it("should slow a mother to 0.95 of a slower escort in its group (:744-756)", () => {
    // Arrange: escort #3 at 200 m/s, above a quarter of 350 and under 280:
    // the group loop takes 0.95 x 200 = 190 and the escort-group loop
    // (:758-770) finds nothing under 190.
    const fixture = withShip(loadAiFixture("escort/formation"), 3, {
      maxSpeed: 200,
    });

    // Act
    const speed = atPoint(fixture, 1, (ctx) => cruiseSpeed(ctx));

    // Assert
    expect(speed).toBe(190);
  });

  it("should cruise a lone ship at its top speed (:771-775)", () => {
    // Arrange: escort/scan-ignores-pod's escort #1 has no group and no escorts.
    const fixture = loadAiFixture("escort/scan-ignores-pod");

    // Act
    const speed = atPoint(fixture, 1, (ctx) => cruiseSpeed(ctx));

    // Assert
    expect(speed).toBe(fixture.facts.ships[0]?.maxSpeed);
  });
});

describe("fineThreshold (:838-845)", () => {
  it("should write 50 - 6 x government, as every recorded first write did", () => {
    // Arrange
    const writes = ltcacheFirstWrites(FIXTURES, "oolite_fineThreshold");

    // Act
    const replayed = writes.map(
      ({ fixture, at }) =>
        replayRecorded(fixture, at, (ctx) => fineThreshold(ctx)).result,
    );

    // Assert
    expect(replayed).toEqual(writes.map((w) => w.value));
    expect(writes.length).toBeGreaterThan(0);
  });
});

describe("playerRoleAssessment at each ship's start (:1170-1205, D8, D-23)", () => {
  const starts = FIXTURES.flatMap((fixture) =>
    startsOf(fixture).map((start) => ({ fixture, start })),
  );

  it.each(
    starts.map(({ fixture, start }) => [
      `${fixture.scenario.id} ship ${String(start.ship)}`,
      fixture,
      start,
    ]),
  )(
    "should draw and write the player role as the oracle did (%s)",
    (_name, fixture, start) => {
      // Arrange
      const world = replayStartsUpTo(fixture, start);

      // Act
      const run = world.run(start);

      // Assert
      expect(run.draws).toEqual(start.draws);
      expect(run.crossWrites).toEqual(start.crossWrites);
      expect(run.ownRole).toBe(start.ownRole);
      expect(run.known).toBe(true);
    },
  );

  it("should have the followers of group/shared-player-role copy the leader's role without a draw", () => {
    // Arrange
    const fixture = loadAiFixture("group/shared-player-role");
    const followerStarts = startsOf(fixture).filter((s) => s.ship !== 1);

    // Act / Assert
    expect(followerStarts.map((s) => s.draws)).toEqual([[], []]);
    expect(followerStarts.map((s) => s.ownRole)).toEqual([
      "player-unknown",
      "player-unknown",
    ]);
  });
});

describe("shipInRoleCategory's player branch (core/player-threat, :1310-1329)", () => {
  const fixture = loadAiFixture("core/player-threat");
  const checks = evalsOf(fixture, "configurationThreatRoleCheck");
  const odds = evalsOf(fixture, "conditionThreatOdds");

  it("should re-assess the player's role on the second think and leave this.playerRole player-unknown", () => {
    // Arrange
    const at = checks.find((c) => c.entry.tick === 661);
    const next = odds.find((c) => c.entry.tick === 661);
    if (at === undefined || next === undefined) throw new Error("no tick 661");

    // Act
    const run = replayRecorded(fixture, at, threatRoleCheck(at.entry));

    // Assert: the next eval's entry (the controller's playerRole and the
    // long-term flag), and no draw (the start already decided the role).
    expect(run.draws).toEqual(at.entry.draws);
    expect(playerRoleKnown(run.ai)).toBe(true);
    expect(playerRole(run.ai)).toBe(next.entry.entry.playerRole);
    expect(ltcacheEntry(run.ai, "shipInRoleCategory")).toBe(
      decodeRecorded(
        next.entry.entry.ltcache["oolite_shipInRoleCategory"] ?? null,
      ),
    );
  });

  it("should leave this.playerRole undefined on the first think, which does not call it", () => {
    // Arrange
    const at = checks.find((c) => c.entry.tick === 61);
    const next = odds.find((c) => c.entry.tick === 61);
    if (at === undefined || next === undefined) throw new Error("no tick 61");

    // Act
    const run = replayRecorded(fixture, at, threatRoleCheck(at.entry));

    // Assert
    expect(next.entry.entry.playerRole).toBeUndefined();
    expect(playerRoleKnown(run.ai)).toBe(false);
  });
});

describe("friendlyStation and hostileStation through the station conditions (:886-984, :1826-1835, :1909-1916)", () => {
  it("should answer every recorded conditionFriendlyStationNearby as the oracle did", () => {
    // Act
    const run = replayConditionEverywhere(
      "conditionFriendlyStationNearby",
      friendlyStationNearby,
    );

    // Assert
    expect(run.differences).toEqual([]);
    expect(run.compared).toBeGreaterThan(0);
  });

  it("should answer every recorded conditionHostileStationNearby as the oracle did, the pirate rock hermit included", () => {
    // Act
    const run = replayConditionEverywhere(
      "conditionHostileStationNearby",
      hostileStationNearby,
    );

    // Assert
    expect(run.differences).toEqual([]);
    expect(run.compared).toBeGreaterThan(0);
    expect(run.trueResults).toBeGreaterThan(0);
  });
});

describe("ignorePlayerFriendlyFire (pirate/attack-responses, :988-1028)", () => {
  const fixture = loadAiFixture("pirate/attack-responses");

  it("should forgive the player who assisted, drawing once at :998 and keeping the assist above 0.5", () => {
    // Arrange: tick 140, the player (#5, the last assist) hits the pirate
    // while not targeting it; the oracle drew 0.5 at :998 and then said
    // oolite_friendlyFire, so the helper answered true.
    const at = evalsOf(
      fixture,
      "responseComponent_standard_shipBeingAttacked",
    ).find((e) => e.entry.tick === 140);
    if (at === undefined) throw new Error("no tick 140 response");

    // Act
    const run = replayRecorded(
      fixture,
      at,
      (ctx) => ignorePlayerFriendlyFire(ctx),
      {
        tree: "replay",
      },
    );

    // Assert
    expect(run.result).toBe(true);
    expect(run.draws).toEqual([0.5]);
    expect(readEntry(run.ai, "lastAssist")).toBe(5);
  });

  it("should forget the assist when the draw is under 0.5 (:999-1003)", () => {
    // Arrange: the same state with a draw of 0.25.
    const at = evalsOf(
      fixture,
      "responseComponent_standard_shipBeingAttacked",
    ).find((e) => e.entry.tick === 140);
    if (at === undefined) throw new Error("no tick 140 response");

    // Act
    const run = replayRecorded(
      {
        ...fixture,
        draws: [{ ship: 1, values: replaceDraw(fixture, 1, 6, 0.25) }],
      },
      at,
      (ctx) => ignorePlayerFriendlyFire(ctx),
      { tree: "replay" },
    );

    // Assert
    expect(run.result).toBe(true);
    expect(readEntry(run.ai, "lastAssist")).toBe(0);
  });
});

describe("the helpers no fixture reaches alone", () => {
  // escort/mother-attacked: the trader #1 leads escorts #2 and #3; the
  // pirate #4 (bounty 40) targets #1 with a hostile target; nobody flees.
  const fixture = loadAiFixture("escort/mother-attacked");

  it("should find a mother and its escorts allied and the pirate not (allied, :601-657)", () => {
    // Act
    const answers = atPoint(fixture, 2, (ctx) => [
      allied(ctx, 1, 2),
      allied(ctx, 2, 3),
      allied(ctx, 2, 1),
      allied(ctx, 1, 4),
      allied(ctx, 4, 2),
    ]);

    // Assert: the same group (:608-612) for the first three; no relation
    // and two neutral scan classes for the last two (:657).
    expect(answers).toEqual([true, true, true, false, false]);
  });

  it("should call the pirate aggressive and fighting and the idle escort neither (isAggressive :1030-1037, isFighting :1050-1057)", () => {
    // Act
    const answers = atPoint(fixture, 2, (ctx) => [
      isAggressive(ctx, 4),
      isFighting(ctx, 4),
      isAggressive(ctx, 3),
      isFighting(ctx, 3),
    ]);

    // Assert
    expect(answers).toEqual([true, true, false, false]);
  });

  it("should never call a ship escaping while the tree pursues unlikely targets, nor an aggressive or near one (isEscaping :1040-1047)", () => {
    // Act: the pirate is aggressive and within 15 km of the escort.
    const escaping = atPoint(fixture, 2, (ctx) => isEscaping(ctx, 4));

    // Assert
    expect(escaping).toBe(false);
  });

  it("should call a fast, calm, distant ship escaping (isEscaping :1040-1047)", () => {
    // Arrange: #3 moved 20 km away at 400 m/s, faster than the escort's top
    // speed and its own speed, with no hostile target.
    const far = withShip(fixture, 3, {
      position: [0, 0, 20000],
      speed: 400,
    });

    // Act
    const escaping = atPoint(far, 2, (ctx) => isEscaping(ctx, 3));

    // Assert
    expect(escaping).toBe(true);
  });

  it("should turn a ship on a Thargoid, ask its group for help, say so and drop its other defense targets (respondToThargoids :1209-1237)", () => {
    // Arrange: no ship in any fixture is a Thargoid (none in v2.4); the
    // escort #2 targets the pirate #4 and defends against #4 and #3, and
    // #3 is made a Thargoid.
    const thargoid = withShip(withShip(fixture, 2, { target: 4 }), 3, {
      scanClass: "CLASS_THARGOID",
    });
    const run = atPointWithControl(thargoid, 2, (ctx) => {
      addDefenseTarget(ctx.ai, 4, (id) => ctx.view.isValid(id));
      addDefenseTarget(ctx.ai, 3, (id) => ctx.view.isValid(id));
      return respondToThargoids(ctx, 3, true);
    });

    // Assert: noteDistraction, the target switch, the help request, then the
    // comms (:1216-1227); only the Thargoid stays a defense target (:1229-1236).
    expect(run.result).toBe(true);
    expect(run.calls.map((c) => c.member)).toEqual([
      "noteDistraction",
      "setTarget",
      "requestHelpFromGroup",
    ]);
    expect(run.calls[1]?.args).toEqual([2, 3]);
    expect(run.defense).toEqual([3]);
  });
});

// Helpers

/** A recorded first write of a long-term cache entry: the eval that wrote it, and the value. */
interface LtcacheWrite {
  readonly fixture: AiFixture;
  readonly at: IndexedEval;
  readonly value: unknown;
}

/**
 * Every eval whose entry lacks the long-term entry `key` while the same
 * ship's next eval at the same tick has it: that eval wrote it.
 */
function ltcacheFirstWrites(
  fixtures: readonly AiFixture[],
  key: string,
): LtcacheWrite[] {
  return fixtures.flatMap((fixture) => {
    const evals: IndexedEval[] = [];
    fixture.trace.forEach((entry, index) => {
      if (entry.type === "eval") evals.push({ index, entry });
    });
    return evals.flatMap((at, i) => {
      const next = evals
        .slice(i + 1)
        .find((e) => e.entry.ship === at.entry.ship);
      if (next === undefined || next.entry.tick !== at.entry.tick) return [];
      const before = at.entry.entry.ltcache[key];
      const after = next.entry.entry.ltcache[key];
      if (before !== undefined || after === undefined) return [];
      return [{ fixture, at, value: decodeRecorded(after) }];
    });
  });
}

/** One ship's start as the oracle recorded it. */
interface RecordedStart {
  readonly ship: number;
  readonly tick: number;
  readonly index: number;
  /** The player-role draws (`:1184`, `:1200`) the ship took in its start. */
  readonly draws: readonly number[];
  /** The ship's intership writes on another ship: `[target, role]`. */
  readonly crossWrites: readonly (readonly [number, string])[];
  /** The ship's own role after the start. */
  readonly ownRole: string | null;
}

/** Every start of `fixture` in trace order with what the oracle recorded in it. */
function startsOf(fixture: AiFixture): RecordedStart[] {
  const starts: RecordedStart[] = [];
  fixture.trace.forEach((entry, index) => {
    if (entry.type !== "start") return;
    const rest = fixture.trace.slice(index + 1);
    const end = rest.findIndex(
      (e) => e.type === "start" || ("tick" in e && e.tick !== entry.tick),
    );
    const window = end === -1 ? rest : rest.slice(0, end);
    const draws = window.flatMap((e) =>
      e.type === "draw" &&
      e.ship === entry.ship &&
      /oolite-priorityai\.js:(1184|1200):/.test(e.site)
        ? [e.value]
        : [],
    );
    const writes = window.flatMap((e) =>
      e.type === "intership" &&
      e.by === entry.ship &&
      e.key === "oolite_player_role" &&
      typeof e.value === "string"
        ? [[e.ship, e.value] as const]
        : [],
    );
    starts.push({
      ship: entry.ship,
      tick: entry.tick,
      index,
      draws,
      crossWrites: writes.filter(([ship]) => ship !== entry.ship),
      ownRole:
        writes.filter(([ship]) => ship === entry.ship).at(-1)?.[1] ?? null,
    });
  });
  return starts;
}

/** What one replayed start did. */
interface StartRun {
  readonly draws: readonly number[];
  readonly crossWrites: readonly (readonly [number, string])[];
  readonly ownRole: string | null;
  readonly known: boolean;
}

/**
 * The ships' starts of `fixture` before `until`, replayed in trace order on
 * started components; `run` replays `until` itself. Each start runs
 * `playerRoleAssessment` on its ship's scripted stream, and a `writeShared`
 * of the role is applied to the target's component, as the world's control
 * does (plan 23-06).
 */
function replayStartsUpTo(
  fixture: AiFixture,
  until: RecordedStart,
): { run: (start: RecordedStart) => StartRun } {
  const components = new Map<EntityId, AiComponent>();
  const runOne = (start: RecordedStart): StartRun => {
    const ai = startedComponent("replay", start.tick);
    components.set(start.ship, ai);
    const crossWrites: [number, string][] = [];
    const base = recordingControl(fixture, {
      ship: start.ship,
      tick: start.tick,
    });
    const writeShared: ShipControl["writeShared"] = (
      id,
      target,
      key,
      field,
      value,
    ) => {
      const other = components.get(target);
      if (
        id === start.ship &&
        key === "prole" &&
        field === "role" &&
        typeof value === "string"
      ) {
        crossWrites.push([target, value]);
        if (other !== undefined) setPlayerRole(other, value);
      }
    };
    // Every other member records through the harness's control.
    const ctl = new Proxy(base.ctl, {
      get: (target, member, receiver): unknown =>
        member === "writeShared"
          ? writeShared
          : Reflect.get(target, member, receiver),
    });
    const stream = scriptedRandom(
      fixture,
      start.ship,
      drawsBefore(fixture, start),
    );
    const ctx: AiContext = {
      self: start.ship,
      view: fakeView(fixture, start.tick, components),
      ctl,
      ai,
      random: stream.random,
    };
    playerRoleAssessment(ctx);
    return {
      draws: stream.drawn,
      crossWrites,
      ownRole: playerRole(ai),
      known: playerRoleKnown(ai),
    };
  };
  for (const start of startsOf(fixture)) {
    if (start.index >= until.index) break;
    runOne(start);
  }
  return { run: runOne };
}

/** The ship's draws recorded before its start. */
function drawsBefore(fixture: AiFixture, start: RecordedStart): number {
  return fixture.trace
    .slice(0, start.index)
    .filter((e) => e.type === "draw" && e.ship === start.ship).length;
}

/**
 * `core/player-threat`'s scenario-defined configuration (`synthetic` in the
 * fixture): `if (getParameter("threat_thinks"))
 * shipInRoleCategory(player.ship, "oolite-pirate")`, re-implemented here so
 * over the ported `shipInRoleCategory`; `threat_thinks` is read from the
 * entry (the counter write is the scenario's own).
 */
function threatRoleCheck(entry: EvalEntry): (ctx: AiContext) => void {
  const thinks = entry.entry.parameters["threat_thinks"];
  return (ctx) => {
    if (typeof thinks === "number" && thinks !== 0) {
      shipInRoleCategory(ctx, ctx.view.playerId, "oolite-pirate");
    }
  };
}

/** `conditionFriendlyStationNearby` (`:1826-1835`), re-implemented over the ported `friendlyStation`. */
function friendlyStationNearby(ctx: AiContext): boolean {
  const nearest = ltcacheEntry(ctx.ai, "nearestStation");
  if (nearest <= 0) return false;
  return (
    friendlyStation(ctx, nearest) && distance(ctx, nearest) < SCANNER_RANGE
  );
}

/** `conditionHostileStationNearby` (`:1909-1916`), re-implemented over the ported `hostileStation`. */
function hostileStationNearby(ctx: AiContext): boolean {
  const nearest = ltcacheEntry(ctx.ai, "nearestStation");
  if (nearest <= 0) return false;
  return hostileStation(ctx, nearest) && distance(ctx, nearest) < 51200;
}

/** Replay every recorded eval of `fn` in the families through `condition`, comparing results and draws. */
function replayConditionEverywhere(
  fn: string,
  condition: (ctx: AiContext) => boolean,
): { compared: number; trueResults: number; differences: string[] } {
  let compared = 0;
  let trueResults = 0;
  const differences: string[] = [];
  for (const fixture of FIXTURES) {
    for (const at of evalsOf(fixture, fn)) {
      compared += 1;
      if (at.entry.result === true) trueResults += 1;
      const run = replayRecorded(fixture, at, condition);
      if (run.result !== at.entry.result) {
        differences.push(
          `${fixture.scenario.id} ship ${String(at.entry.ship)} tick ${String(at.entry.tick)}: ${String(run.result)}`,
        );
      }
      if (JSON.stringify(run.draws) !== JSON.stringify(at.entry.draws)) {
        differences.push(
          `${fixture.scenario.id}: draws ${JSON.stringify(run.draws)}`,
        );
      }
    }
  }
  return { compared, trueResults, differences };
}

/** The values of `ship`'s draws with the one at `index` replaced. */
function replaceDraw(
  fixture: AiFixture,
  ship: number,
  index: number,
  value: number,
): number[] {
  const values = [
    ...(fixture.draws.find((d) => d.ship === ship)?.values ?? []),
  ];
  values[index] = value;
  return values;
}

/** `fixture` with one ship's facts changed from tick 0. */
function withShip(
  fixture: AiFixture,
  ship: number,
  change: Partial<
    Pick<
      AiFixture["facts"]["ships"][number],
      "position" | "speed" | "target" | "scanClass" | "maxSpeed"
    >
  >,
): AiFixture {
  return {
    ...fixture,
    changes: [...fixture.changes, { tick: 0, ship, ...change }],
  };
}

/** Run `fn` on a started component of `ship` at tick 0 of `fixture`. */
function atPoint<T>(
  fixture: AiFixture,
  ship: number,
  fn: (ctx: AiContext) => T,
): T {
  return replayEval(fixture, { kind: "point", ship, tick: 0 }, fn).result;
}

/** As `atPoint`, also returning the control calls and the defense targets afterwards. */
function atPointWithControl<T>(
  fixture: AiFixture,
  ship: number,
  fn: (ctx: AiContext) => T,
): {
  result: T;
  calls: readonly { member: string; args: readonly unknown[] }[];
  defense: EntityId[];
} {
  let defense: EntityId[] = [];
  const run = replayEval(fixture, { kind: "point", ship, tick: 0 }, (ctx) => {
    const result = fn(ctx);
    defense = [...defenseTargets(ctx.ai, (id) => ctx.view.isValid(id))];
    return result;
  });
  return { result: run.result, calls: run.calls, defense };
}
