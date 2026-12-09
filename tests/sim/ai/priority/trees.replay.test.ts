// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The trader, pirate and law trees against the oracle, whole (Phase 23 plan
 * 23-23, AI-02 criterion 1; the pirate trees, plan 23.1-15; the law trees, plan
 * 25-10): every fixture of `REPLAYED_FAMILIES` replays
 * through the priority module tick by tick (`replayTimeline`, `./replay.ts`),
 * think by think, under the comparison unit of review round 1: the walk and
 * behaviour, the draws, the ship sets and calls, the decoded parameters, the
 * handler set and the wake of one think, with what its own drain delivers.
 * Every expected value comes from the fixtures, recorded by running Oolite's
 * `oolite-priorityai.js` and `oolite-traderAI.js` (pin 7437f22); none comes
 * from running the port. The scenarios' synthetic functions are
 * re-implemented here exactly as `scenario.synthetic` defines them.
 *
 * `ELSEWHERE` names the families that another file replays.
 */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { PRIORITY_TABLES } from "../../../../src/sim/ai/priority.js";
import {
  communicate,
  setCommunicationsRole,
} from "../../../../src/sim/ai/priority/comms.js";
import { LAW_BEHAVIOURS } from "../../../../src/sim/ai/priority/behaviours-law.js";
import { BEHAVIOURS } from "../../../../src/sim/ai/priority/behaviours.js";
import {
  reconsider,
  setPriorities,
  startPriority,
} from "../../../../src/sim/ai/priority/engine.js";
import { configurationAppointGroupLeader } from "../../../../src/sim/ai/priority/configurations-pirate.js";
import { treeFlag } from "../../../../src/sim/ai/priority/flags.js";
import type { TreeFlag } from "../../../../src/sim/ai/priority/flags.js";
import { applyHandlers } from "../../../../src/sim/ai/priority/handlers.js";
import {
  oddsAssessment,
  shipInRoleCategory,
} from "../../../../src/sim/ai/priority/helpers.js";
import {
  commsRole,
  isStarted,
  PRIORITY_PARAM_KEYS,
  playerRole,
  playerRoleKnown,
  readEntry,
  readSlot,
  readState,
  writeState,
} from "../../../../src/sim/ai/priority/state.js";
import {
  PIRATE_INTERCEPTOR_TREE_IDS,
  pirateStartBranch,
  policeTreeFor,
  TRADER_TREE_IDS,
  TREE_IDS,
  TREE_STARTS,
  TREES,
  traderTreeFor,
} from "../../../../src/sim/ai/priority/trees.js";
import { getWaypointGenerator } from "../../../../src/sim/ai/priority/waypoints.js";
import type {
  AiComponent,
  AiContext,
  ParamValue,
} from "../../../../src/sim/ai/types.js";
import type { DockingInstructions } from "../../../../src/sim/world/control.js";
import type { EntityId } from "../../../../src/sim/world/ids.js";
import {
  MAX_AI_PARAMS_KEYS,
  MAX_ENTITY_MAGNITUDE,
  MAX_SNAPSHOT_PARAM_LENGTH,
  MAX_SNAPSHOT_STRING_LENGTH,
  MAX_UINT32,
} from "../../../../src/sim/world/limits.js";
import type { WorldView } from "../../../../src/sim/world/view.js";
import type { AiFixture, ShipFacts } from "../../../oracles/ai/schema.js";
import {
  fakeView,
  lawTreeOf,
  loadAiFixture,
  oracleThinks,
  pirateTreeOf,
  replayEval,
  replayTimeline,
} from "./replay.js";
import type { ReplayCall } from "./replay.js";
import type {
  Residual,
  SyntheticFunctions,
  SyntheticScratch,
  TimelineExclusion,
  TimelineOptions,
  TimelineResult,
} from "./replay.js";

const FIXTURE_ROOT = join(process.cwd(), "tests/oracles/ai/fixtures");

/** The fixture families this file replays whole. */
const REPLAYED_FAMILIES = [
  "core",
  "trader",
  "pirate",
  "police",
  "hunter",
  "defence",
] as const;

/** The families replayed elsewhere, with their owner. */
const ELSEWHERE: Readonly<Record<string, string>> = {
  escort:
    "plan 23-33: escort.replay.test.ts (the escort tree and the escort replays) and d16.replay.test.ts (the D-16, D-21 and D-22 replays)",
  group:
    "plan 23-33: escort.replay.test.ts (the group and startup-pair replays) and d16.replay.test.ts",
  station:
    "plan 25-13: the main station is a record with a responder, not a priority AI, and tests/sim/world/station-responder.test.ts replays the family (recorded by plan 25-06)",
};

/** The fixture ids of a family, from the directory. */
function idsOf(family: string): string[] {
  return readdirSync(join(FIXTURE_ROOT, family))
    .filter((name) => name.endsWith(".json"))
    .map((name) => `${family}/${name.slice(0, -".json".length)}`)
    .sort();
}

const IDS: readonly string[] = REPLAYED_FAMILIES.flatMap((f) => idsOf(f));

/** A residual with the reason the oracle's nesting and Wegolite's drain differ in order. */
interface PinnedResidual extends Residual {
  readonly why: string;
}

/** Why the leader of a police patrol hears of its new wingman after the wingman's think. */
const WINGMAN_ACCEPTED =
  "configurationEscortGroupLeader offers the ship to its leader (oolite-priorityai.js:4784), and Oolite runs the leader's shipAcceptedEscort handler inside the offer (ShipEntity.m:11971); Wegolite queues it for the per-think drain (plan 25-10)";

/**
 * The residuals by fixture: the oracle delivered each nested (depth 1) inside
 * the sender's think, Wegolite delivers it to the other ship in the drain
 * after that think (D-16). Every fixture not listed must replay with none.
 */
const RESIDUALS: Readonly<Record<string, readonly PinnedResidual[]>> = {
  "trader/repels-attacker": [
    {
      tick: 61,
      from: 1,
      to: 2,
      name: "shipTargetLost",
      why: "behaviourRepelCurrentTarget's escort-group walk clears escort 2's target (:3522-3525) and Oolite's noteLostTarget runs escort 2's handler inside the walk; Wegolite's standDownEscorts queues it for the per-think drain",
    },
    {
      tick: 61,
      from: 1,
      to: 3,
      name: "shipTargetLost",
      why: "the same walk for escort 3, after escort 2, in the walk's order (the drain keeps it)",
    },
  ],
  "pirate/comms-target-attacks": [
    {
      tick: 61,
      from: 2,
      to: 1,
      name: "commsMessageReceived",
      why: "behaviourRobTarget's pirate demand (oolite-priorityai.js:3680-3690) reaches the trader through commsMessage, whose commsMessageReceived Oolite runs inside the pirate's think; Wegolite's communicate queues it for the per-think drain (plan 23.1-15)",
    },
  ],
  "police/wingman-accepted": [
    {
      tick: 61,
      from: 2,
      to: 1,
      name: "shipAcceptedEscort",
      why: WINGMAN_ACCEPTED,
    },
  ],
  "police/lost-leader": [
    {
      tick: 61,
      from: 3,
      to: 2,
      name: "shipAcceptedEscort",
      why: WINGMAN_ACCEPTED,
    },
  ],
  "police/lost-escort-leader": [
    {
      tick: 61,
      from: 2,
      to: 1,
      name: "shipAcceptedEscort",
      why: WINGMAN_ACCEPTED,
    },
    {
      tick: 61,
      from: 3,
      to: 1,
      name: "shipAcceptedEscort",
      why: WINGMAN_ACCEPTED,
    },
    {
      tick: 3662,
      from: 2,
      to: 3,
      name: "shipAcceptedEscort",
      why: WINGMAN_ACCEPTED,
    },
  ],
};

/**
 * The one think the replay does not hold against the oracle (plans 23-12 and
 * 23-20): its later thinks depend on it, so the trader is not compared past
 * it.
 */
const EXCLUSIONS: Readonly<Record<string, readonly TimelineExclusion[]>> = {
  "trader/jump-waits-for-escorts": [
    {
      ship: 1,
      tick: 61,
      reason:
        "the escorts are STATUS_LAUNCHING until tick 600, so Oolite's conditionAllEscortsInFlight is false and the trader flies 300 km ahead without the countdown; no AI-visible launch status exists before Phase 25 (todo 2026-12-02-ai-ship-status-launching-and-exiting.md)",
    },
  ],
};

/** The ships of a fixture this plan does not replay, by fixture, with the owner. */
const NOT_REPLAYED: Readonly<Record<string, readonly number[]>> = {
  // The trader's two escorts run oolite-escortAI.js; d16.replay.test.ts replays
  // this fixture with them (plan 23-33).
  "trader/repels-attacker": [2, 3],
};

const SYNTHETIC: SyntheticFunctions = {
  conditions: {
    // core/walker
    conditionWalkerFalse: () => false,
    conditionWalkerTrue: () => true,
    // core/player-threat: setParameter("threat_odds", oddsAssessment()); return false
    conditionThreatOdds: (ctx, scratch) => {
      scratch.set("threat_odds", oddsAssessment(ctx));
      return false;
    },
    // trader/comms-windows: clock.adjustedSeconds < 40
    conditionCommsEarly: (ctx) => ctx.view.tick / 120 < 40,
  },
  steps: {
    // core/walker: setParameter("walker_count", (getParameter("walker_count") || 0) + 1)
    configurationWalkerCount: (_ctx, scratch) => {
      scratch.set("walker_count", countOf(scratch, "walker_count") + 1);
    },
    behaviourWalkerWrong: (ctx) => {
      ctx.ctl.perform(ctx.self, "TUMBLE");
    },
    behaviourWalkerIdle: (ctx) => {
      ctx.ctl.perform(ctx.self, "IDLE");
    },
    // core/player-threat: if (getParameter("threat_thinks"))
    // shipInRoleCategory(player.ship, "oolite-pirate"); then count the think
    configurationThreatRoleCheck: (ctx, scratch) => {
      if (countOf(scratch, "threat_thinks") !== 0) {
        shipInRoleCategory(ctx, ctx.view.playerId, "oolite-pirate");
      }
      scratch.set("threat_thinks", countOf(scratch, "threat_thinks") + 1);
    },
    behaviourThreatIdle: (ctx) => {
      ctx.ctl.perform(ctx.self, "IDLE");
    },
    // trader/comms-windows: the standard handlers, then the sends
    behaviourCommsThreeTwo: (ctx) => {
      applyHandlers(ctx, "standard");
      communicate(ctx, "oolite_makeDistressCall", {}, 3);
      communicate(ctx, "oolite_makeDistressCall", {}, 2);
    },
    behaviourCommsFour: (ctx) => {
      applyHandlers(ctx, "standard");
      communicate(ctx, "oolite_makeDistressCall", {}, 4);
    },
  },
};

/** A synthetic count (`getParameter(key) || 0`). */
function countOf(scratch: SyntheticScratch, key: string): number {
  const value = scratch.get(key);
  return typeof value === "number" ? value : 0;
}

/**
 * The replay options of a fixture: the scenario's functions and the pinned
 * exclusions; a pirate or law fixture also its ships' trees and Wegolite's
 * frame (their patrols do not turn over with the mirror, `TimelineOptions.frame`).
 */
function optionsOf(fixture: AiFixture): TimelineOptions {
  const base = {
    synthetic: SYNTHETIC,
    exclusions: EXCLUSIONS[fixture.scenario.id] ?? [],
  };
  const [family = ""] = fixture.scenario.id.split("/");
  switch (family) {
    case "pirate":
      return { ...base, treeOf: pirateTreeOf(fixture), frame: "wegolite" };
    case "police":
    case "hunter":
    case "defence":
      return { ...base, treeOf: lawTreeOf(fixture), frame: "wegolite" };
    default:
      return base;
  }
}

/** Replay a fixture whole with its options (`optionsOf`). */
function replay(fixture: AiFixture): TimelineResult {
  return replayTimeline(fixture, optionsOf(fixture));
}

/** What differs between a replay's residuals and the pinned list of its fixture. */
function residualProblems(
  id: string,
  result: TimelineResult,
  pins: Readonly<Record<string, readonly PinnedResidual[]>>,
): string[] {
  const want = (pins[id] ?? []).map(({ tick, from, to, name }) => ({
    tick,
    from,
    to,
    name,
  }));
  return JSON.stringify(result.residuals) === JSON.stringify(want)
    ? []
    : [
        `${id}: residuals ${JSON.stringify(result.residuals)} != ${JSON.stringify(want)}`,
      ];
}

/** The first divergence on one line ("none" without one), so a failure names its tick, ship and site. */
function divergenceLine(result: TimelineResult): string {
  const d = result.divergence;
  return d === null
    ? "none"
    : `tick ${String(d.tick)} ship ${String(d.ship)} ${d.site}: ${JSON.stringify(d.got)} != ${JSON.stringify(d.want)}`;
}

/** The oracle's events at depth 1 or more from one ship to another (a residual can only be one). */
function nestedToOthers(fixture: AiFixture): Residual[] {
  let tick = fixture.ticks.first;
  const out: Residual[] = [];
  for (const entry of fixture.trace) {
    if ("tick" in entry) tick = entry.tick;
    if (
      entry.type === "event" &&
      entry.depth >= 1 &&
      typeof entry.from === "number" &&
      entry.from !== entry.to
    ) {
      out.push({ tick, from: entry.from, to: entry.to, name: entry.name });
    }
  }
  return out;
}

describe("the trader starts and flies the calm-dock trace tick by tick (Task 1, tracer)", () => {
  it.each(["core/first-wake", "trader/calm-dock"])(
    "should replay %s whole with no divergence and no residual",
    (id) => {
      // Arrange
      const fixture = loadAiFixture(id);

      // Act
      const result = replayTimeline(fixture);

      // Assert
      expect(result.divergence).toBeNull();
      expect(result.residuals).toEqual([]);
      expect(result.compared.map((t) => [t.kind, t.tick])).toEqual(
        fixture.trace.flatMap((e) =>
          e.type === "start" || e.type === "wake" ? [[e.type, e.tick]] : [],
        ),
      );
    },
  );

  it("should fail the calm-dock start when the start skips playerRoleAssessment (mutation)", () => {
    // Arrange
    const fixture = loadAiFixture("trader/calm-dock");
    const tables = {
      ...PRIORITY_TABLES,
      treeStarts: {
        ...PRIORITY_TABLES.treeStarts,
        trader: (ctx: AiContext) => {
          setCommunicationsRole(ctx, "trader", null);
          setPriorities(ctx, "trader");
        },
      },
    };

    // Act
    const result = replayTimeline(fixture, { tables });

    // Assert
    expect(result.divergence).toMatchObject({ tick: 0, ship: 1 });
    expect(result.divergence?.site).toMatch(/^draws/);
  });
});

describe("every fixture of the replayed families replays whole", () => {
  it("should have one case per fixture file of each family", () => {
    // Arrange
    const files = REPLAYED_FAMILIES.flatMap((family) =>
      readdirSync(join(FIXTURE_ROOT, family)).filter((n) =>
        n.endsWith(".json"),
      ),
    );

    // Assert
    expect(IDS).toHaveLength(files.length);
    expect(IDS.length).toBeGreaterThanOrEqual(96);
  });

  it.each(IDS)(
    "should replay %s think by think up to its pinned residuals",
    (id) => {
      // Arrange
      const fixture = loadAiFixture(id);

      // Act
      const result = replay(fixture);

      // Assert
      expect(divergenceLine(result)).toBe("none");
      expect(residualProblems(id, result, RESIDUALS)).toEqual([]);
      expect(result.compared.length).toBeGreaterThan(0);
      expect(
        result.compared.length +
          result.excluded.length +
          result.unreplayed.length,
      ).toBe(oracleThinks(fixture).length);
      expect([
        ...new Set(
          result.unreplayed
            .filter(
              (t) => !(EXCLUSIONS[id] ?? []).some((x) => x.ship === t.ship),
            )
            .map((t) => t.ship),
        ),
      ]).toEqual(NOT_REPLAYED[id] ?? []);
    },
  );

  it("should pin a residual only where the oracle nested an event to another ship", () => {
    // Arrange
    const misplaced = Object.entries(RESIDUALS).flatMap(([id, pins]) => {
      const nested = nestedToOthers(loadAiFixture(id));

      // Act
      return pins.filter(
        (pin) =>
          !nested.some(
            (n) =>
              n.tick === pin.tick &&
              n.from === pin.from &&
              n.to === pin.to &&
              n.name === pin.name,
          ),
      );
    });

    // Assert
    expect(misplaced).toEqual([]);
  });

  it("should fail a fixture with no nested event to another ship when it pins a residual (mutation of the empty-list rule)", () => {
    // Arrange
    const id = "trader/calm-dock";
    const fixture = loadAiFixture(id);
    const extra: PinnedResidual = {
      tick: 134,
      from: 1,
      to: 100,
      name: "shipTargetLost",
      why: "a residual no nesting explains",
    };

    // Act
    const result = replay(fixture);

    // Assert
    expect(nestedToOthers(fixture)).toEqual([]);
    expect(residualProblems(id, result, RESIDUALS)).toEqual([]);
    expect(
      residualProblems(id, result, { ...RESIDUALS, [id]: [extra] }),
    ).not.toEqual([]);
  });

  it.each([
    ["trader/calm-dock", "trader"],
    ["trader/smuggler-calm-dock", "trader-smuggler"],
    ["trader/courier-transit", "trader-courier"],
  ])("should run %s under the %s tree its role selects", (id, tree) => {
    // Arrange
    const fixture = loadAiFixture(id);
    const role = fixture.facts.ships.find((s) => s.id === 1)?.primaryRole;

    // Act
    const result = replay(fixture);
    const ai = result.components.get(1);

    // Assert
    expect(result.divergence).toBeNull();
    expect(traderTreeFor(role ?? "")).toBe(tree);
    expect(ai === undefined ? null : readSlot(ai.params, "tree")).toBe(tree);
  });

  it.each(IDS)(
    "should leave the same components when %s runs the module's own think",
    (id) => {
      // Arrange
      const fixture = loadAiFixture(id);

      // Act
      const walked = replay(fixture);
      const own = replayTimeline(fixture, {
        ...optionsOf(fixture),
        think: "module",
      });

      // Assert
      expect(own.divergence).toBeNull();
      expect([...own.components]).toEqual([...walked.components]);
    },
  );
});

describe("the explicit exclusion and the families replayed elsewhere", () => {
  it.each(Object.entries(EXCLUSIONS))(
    "should still differ from the oracle at the excluded think of %s",
    (id, exclusions) => {
      // Arrange
      const fixture = loadAiFixture(id);

      // Act
      const result = replay(fixture);

      // Assert
      expect(result.excluded.map((x) => x.exclusion)).toEqual(exclusions);
      for (const x of result.excluded) {
        expect(x.difference, x.exclusion.reason).not.toBeNull();
        expect(x.difference).toMatchObject({
          tick: x.exclusion.tick,
          ship: x.exclusion.ship,
        });
      }
    },
  );

  it("should replay each family here or name the plan that replays it", () => {
    // Arrange
    const families = readdirSync(FIXTURE_ROOT, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();

    // Assert
    expect(families).toEqual(
      [...REPLAYED_FAMILIES, ...Object.keys(ELSEWHERE)].sort(),
    );
    expect(Object.keys(ELSEWHERE).sort()).toEqual([
      "escort",
      "group",
      "station",
    ]);
    expect(ELSEWHERE["escort"]).toMatch(/23-33/);
    expect(ELSEWHERE["group"]).toMatch(/23-33/);
    expect(ELSEWHERE["station"]).toMatch(/25-13/);
  });
});

describe("the pirate start branches (plan 23.1-15)", () => {
  it.each([
    // home == destination: local piracy, whatever the system and fuel
    [
      { homeSystem: 7, destinationSystem: 7, currentSystem: 7, fuel: 70 },
      "local",
    ],
    [
      { homeSystem: 7, destinationSystem: 7, currentSystem: 3, fuel: 12 },
      "local",
    ],
    // at home with fuel 7 (70 tenths): outbound
    [
      { homeSystem: 7, destinationSystem: 3, currentSystem: 7, fuel: 70 },
      "outbound",
    ],
    // at home with less: home
    [
      { homeSystem: 7, destinationSystem: 3, currentSystem: 7, fuel: 69 },
      "home",
    ],
    // anywhere else: away, full fuel or not
    [
      { homeSystem: 3, destinationSystem: 7, currentSystem: 7, fuel: 70 },
      "away",
    ],
    [
      { homeSystem: 3, destinationSystem: 7, currentSystem: 12, fuel: 0 },
      "away",
    ],
  ] as const)(
    "should give %o the %s branch, in Oolite's test order",
    (facts, branch) => {
      // Act / Assert
      expect(pirateStartBranch(facts)).toBe(branch);
    },
  );

  it.each([
    ["pirate/freighter-attrition", 1, "pirate-freighter-away"],
    ["pirate/freighter-lead-mission", 1, "pirate-freighter-local"],
    ["pirate/interceptor-station-patrol", 1, "pirate-aegis-raider-local"],
    ["pirate/interceptor-spacelane-patrol", 1, "pirate-interceptor-local"],
    ["pirate/fighter-follow-leader", 3, "pirate-fighter"],
    ["pirate/lurk", 1, "pirate"],
  ])("should run %s ship %i under the %s tree", (id, ship, tree) => {
    // Arrange
    const fixture = loadAiFixture(id);

    // Act
    const result = replay(fixture);
    const ai = result.components.get(ship);

    // Assert
    expect(result.divergence).toBeNull();
    expect(ai === undefined ? null : readSlot(ai.params, "tree")).toBe(tree);
  });

  it.each(PIRATE_INTERCEPTOR_TREE_IDS)(
    "should start %s with its role branch's waypoint generator",
    (tree) => {
      // Arrange: the aegis raider patrols the station, every other
      // interceptor the space lanes (oolite-pirateInterceptorAI.js:49, :57).
      const want = tree.startsWith("pirate-aegis-raider-")
        ? "stationPatrol"
        : "spacelanePatrol";
      fc.assert(
        fc.property(caseArb, (c) => {
          const { ctx } = contextOf(c, tree);

          // Act
          if (!isStarted(ctx.ai)) startPriority(ctx, TREE_STARTS);

          // Assert
          expect(getWaypointGenerator(ctx)).toBe(want);
        }),
        { numRuns: 20 },
      );
    },
  );

  it("should give the non-interceptor pirate trees no waypoint generator", () => {
    fc.assert(
      fc.property(
        caseArb,
        fc.constantFrom(
          "pirate",
          "pirate-fighter",
          "pirate-freighter-local",
          "pirate-freighter-away",
        ),
        (c, tree) => {
          // Arrange
          const { ctx } = contextOf(c, tree);

          // Act
          if (!isStarted(ctx.ai)) startPriority(ctx, TREE_STARTS);

          // Assert
          expect(getWaypointGenerator(ctx)).toBeNull();
        },
      ),
      { numRuns: 20 },
    );
  });
});

describe("the police trees (plan 25-10)", () => {
  it.each([
    ["police", "police"],
    ["interceptor", "police"],
    ["wingman", "police"],
    ["", "police"],
    ["police-station-patrol", "police-station-patrol"],
    ["police-witchpoint-patrol", "police-witchpoint-patrol"],
  ])("should give the role '%s' the tree %s", (role, tree) => {
    // Act / Assert (oolite-policeAI.js:39-56)
    expect(policeTreeFor(role)).toBe(tree);
  });

  it.each([
    ["police", "spacelanePatrol"],
    ["police-station-patrol", "stationPatrol"],
    ["police-witchpoint-patrol", "witchpointPatrol"],
  ] as const)(
    "should start %s with the waypoint generator %s and a police voice",
    (tree, generator) => {
      fc.assert(
        fc.property(caseArb, (c) => {
          // Arrange
          const { ctx } = contextOf({ ...c, started: false }, tree);

          // Act
          startPriority(ctx, TREE_STARTS);

          // Assert (oolite-policeAI.js:42, :48, :55, :63)
          expect(getWaypointGenerator(ctx)).toBe(generator);
          expect(commsRole(ctx.ai)).toBe("police");
        }),
        { numRuns: 20 },
      );
    },
  );

  it.each([
    ["police/lost-leader", "setPrimaryRole police"],
    ["police/lost-escort-leader", "3.setPrimaryRole police"],
  ])(
    "should fail %s when the new leader keeps its role (mutation)",
    (id, write) => {
      // Arrange
      const fixture = loadAiFixture(id);
      const police = TREES.police.map((entry) =>
        entry.preconfiguration === configurationAppointGroupLeader
          ? {
              ...entry,
              preconfiguration: (ctx: AiContext) => {
                configurationAppointGroupLeader({
                  ...ctx,
                  ctl: { ...ctx.ctl, setPrimaryRole: () => undefined },
                });
              },
            }
          : entry,
      );

      // Act
      const result = replayTimeline(fixture, {
        ...optionsOf(fixture),
        tables: {
          ...PRIORITY_TABLES,
          trees: { ...PRIORITY_TABLES.trees, police },
        },
      });

      // Assert
      expect(result.divergence?.ship).toBe(2);
      expect(result.divergence?.want).toContain(write);
    },
  );
});

/** A rival a lone hunter does not dare to attack, and one it does (`hunter/*-odds`). */
const STRONG = { full: 7, quick: 5.5 };
const WEAK = { full: 3.3, quick: 2.7 };

describe("the hunter tree (plan 25-10)", () => {
  it("should start with the space-lane patrol and a hunter's voice", () => {
    // Arrange
    const fixture = loadAiFixture("hunter/empty-scanner");

    // Act
    const run = walkOf(fixture, 1, "hunter");

    // Assert (oolite-bountyHunterAI.js:37, :40)
    expect(readSlot(run.ai.params, "wpgen")).toBe("spacelanePatrol");
    expect(commsRole(run.ai)).toBe("hunter");
  });

  // Government 3: a fugitive has more than 50, a huntable offender more than 16.
  it.each([
    { bounty: 51, rival: STRONG, attacks: true },
    { bounty: 51, rival: WEAK, attacks: true },
    { bounty: 17, rival: STRONG, attacks: false },
    { bounty: 17, rival: WEAK, attacks: true },
    { bounty: 16, rival: WEAK, attacks: false },
  ])(
    "should attack a ship with bounty $bounty and threat $rival.full: $attacks",
    ({ bounty, rival, attacks }) => {
      // Arrange: a lone hunter (threat 3.3) with one ship on its scanner, and
      // in its sights already (a one-off replay has the target the facts give).
      const recorded = loadAiFixture("hunter/huntable-good-odds");
      const aiming = withShip(recorded, 1, { target: 2 });
      const fixture = withShip(aiming, 2, {
        bounty,
        engine: { threatAssessment: rival },
      });

      // Act
      const run = walkOf(fixture, 1, "hunter");

      // Assert
      expect(
        run.result?.behaviour ===
          LAW_BEHAVIOURS.behaviourCommenceAttackOnCurrentTarget,
      ).toBe(attacks);
    },
  );
});

describe("the defence ship's tree (plan 25-10)", () => {
  it("should start with a defence ship's voice and no waypoint generator", () => {
    // Arrange
    const fixture = loadAiFixture("defence/home-dock");

    // Act
    const run = walkOf(fixture, 1, "defense-ship");

    // Assert (oolite-defenseShipAI.js:34)
    expect(readSlot(run.ai.params, "wpgen")).toBeNull();
    expect(commsRole(run.ai)).toBe("defenseShip");
  });

  it("should dock with its home station when nothing is left to fight", () => {
    // Arrange
    const fixture = loadAiFixture("defence/home-dock");

    // Act
    const run = walkOf(fixture, 1, "defense-ship");

    // Assert
    expect(run.result?.behaviour).toBe(BEHAVIOURS.behaviourDockWithStation);
    expect(readEntry(run.ai, "dockingStation")).toBe(100);
  });

  it.each([
    { hull: "a Viper Interceptor", motor: true, jumps: true },
    { hull: "a Viper", motor: false, jumps: false },
  ])(
    "should jump out of a system without stations in $hull: $jumps",
    ({ motor, jumps }) => {
      // Arrange: fuel for the one neighbour.
      const recorded = withShip(loadAiFixture("defence/no-home-station"), 1, {
        hasHyperspaceMotor: motor,
        fuel: 7,
      });
      const fixture: AiFixture = {
        ...recorded,
        facts: {
          ...recorded.facts,
          stations: [],
          system: {
            ...recorded.facts.system,
            neighbours: [{ id: 12, name: "Near", distance: 3, route: null }],
          },
        },
      };

      // Act
      const run = walkOf(fixture, 1, "defense-ship");

      // Assert
      expect(run.result?.behaviour).toBe(
        jumps
          ? BEHAVIOURS.behaviourEnterWitchspace
          : BEHAVIOURS.behaviourApproachDestination,
      );
    },
  );
});

describe("traderTreeFor (Task 3)", () => {
  it("should give each role the trader script serves the tree its branch picks (oolite-traderAI.js:43-59)", () => {
    // Arrange: the roles the generated auto-AI map gives oolite-traderAI.js.
    const roles = traderScriptRoles();

    // Act
    const trees = Object.fromEntries(roles.map((r) => [r, traderTreeFor(r)]));

    // Assert: smuggler and courier their own, everything else (sun-skimming
    // traders included) the plain trader tree.
    expect(trees).toEqual({
      "sunskim-trader": "trader",
      trader: "trader",
      "trader-courier": "trader-courier",
      "trader-smuggler": "trader-smuggler",
    });
  });

  it("should give every trader tree id a tree and a start", () => {
    // Assert
    for (const tree of TRADER_TREE_IDS) {
      expect(TREES[tree].length).toBeGreaterThan(0);
      expect(typeof TREE_STARTS[tree]).toBe("function");
    }
  });
});

describe("TREE_STARTS by role (Task 3)", () => {
  it.each([
    ["trader", [], ["fleesPreemptively", "noDockingUntilDestination"]],
    ["trader-courier", ["noDockingUntilDestination"], ["fleesPreemptively"]],
    ["trader-smuggler", ["fleesPreemptively"], ["noDockingUntilDestination"]],
  ] as const)(
    "should start %s with its own flags and the shared trader flags",
    (tree, set, unset) => {
      // Act
      const run = startOf(tree);

      // Assert
      for (const flag of [
        "sendsDistressCalls",
        "surrendersEarly",
        "escortsCoverRetreat",
        ...set,
      ] as const) {
        expect(run.result.flag(flag), flag).toBe(true);
      }
      for (const flag of unset) expect(run.result.flag(flag), flag).toBe(false);
    },
  );

  it.each(TRADER_TREE_IDS)(
    "should start %s with the trader comms role, the pin's settings listing no smuggler or courier personality",
    (tree) => {
      // Act
      const run = startOf(tree);

      // Assert (oolite-priorityai.js:6680-6716 has no trader-smuggler or trader-courier entry)
      expect(commsRole(run.ai)).toBe("trader");
    },
  );

  it.each(TRADER_TREE_IDS)(
    "should start %s with the role assessed but this.playerRole unset (:63)",
    (tree) => {
      // Act
      const run = startOf(tree);

      // Assert
      expect(isStarted(run.ai)).toBe(true);
      expect(playerRole(run.ai)).toBe("player-unknown");
      expect(playerRoleKnown(run.ai)).toBe(false);
      expect(readSlot(run.ai.params, "tree")).toBe(tree);
    },
  );

  it.each([
    ["a pirate", "pirate", "trader", true],
    ["a pirate", "pirate", "trader-smuggler", false],
    ["a police ship", "police", "trader", false],
    ["a police ship", "police", "trader-smuggler", true],
  ] as const)(
    "should leave the vicinity of %s (%s) away from stations on the %s tree only when its caution scan dislikes it",
    (_what, role, tree, leaves) => {
      // Arrange: caution-scan's trader, 100 km from the station, ship 2 of
      // the given role on its scanner.
      const fixture = cautionWorld(role);

      // Act
      const run = replayEval(
        fixture,
        { kind: "point", ship: 1, tick: 61, params: { tree } },
        (ctx) => {
          startPriority(ctx, TREE_STARTS);
          ctx.ai.wakeTick = 0;
          return reconsider(ctx, TREES);
        },
      );

      // Assert
      expect(
        run.result?.behaviour === BEHAVIOURS.behaviourLeaveVicinityOfTarget,
      ).toBe(leaves);
    },
  );
});

describe("the trees' totality (Task 3, T-23-47; the escort tree, plan 23-33)", () => {
  it.each(TREE_IDS)(
    "should start and walk %s without a throw, addressing the actor only and leaving the state inside the v5 bounds",
    (tree) => {
      fc.assert(
        fc.property(caseArb, (c) => {
          // Arrange
          const { ctx, calls } = contextOf(c, tree);

          // Act
          if (!isStarted(ctx.ai)) startPriority(ctx, TREE_STARTS);
          ctx.ai.wakeTick = 0;
          reconsider(ctx, TREES);

          // Assert
          expect(calls.every((call) => call.args[0] === c.self)).toBe(true);
          expect(Number.isSafeInteger(ctx.ai.wakeTick)).toBe(true);
          expect(ctx.ai.wakeTick).toBeGreaterThanOrEqual(0);
          expect(ctx.ai.wakeTick).toBeLessThanOrEqual(MAX_UINT32);
          expect(Object.keys(ctx.ai.params).length).toBeLessThanOrEqual(
            MAX_AI_PARAMS_KEYS,
          );
          for (const value of Object.values(ctx.ai.params)) {
            expectInBounds(value);
          }
          expect(reEncoded(ctx.ai.params)).toEqual(priorityKeys(ctx.ai.params));
        }),
        { numRuns: 200 },
      );
    },
  );
});

// Helpers

/** `fixture` with the facts of ship `id` changed. */
function withShip(
  fixture: AiFixture,
  id: number,
  facts: Partial<ShipFacts>,
): AiFixture {
  return {
    ...fixture,
    facts: {
      ...fixture.facts,
      ships: fixture.facts.ships.map((s) =>
        s.id === id ? { ...s, ...facts } : s,
      ),
    },
  };
}

/** The first walk of ship `id` under `tree`, right after its start. */
function walkOf(fixture: AiFixture, id: number, tree: string) {
  return replayEval(
    fixture,
    { kind: "point", ship: id, tick: 61, params: { tree } },
    (ctx) => {
      startPriority(ctx, TREE_STARTS);
      ctx.ai.wakeTick = 0;
      return reconsider(ctx, TREES);
    },
  );
}

/** The roles `src/content/generated/auto-ai-map.json` gives the trader script. */
function traderScriptRoles(): string[] {
  const map: unknown = JSON.parse(
    readFileSync(
      join(process.cwd(), "src/content/generated/auto-ai-map.json"),
      "utf8",
    ),
  );
  if (!Array.isArray(map)) throw new Error("auto-ai-map.json is no list");
  return map.flatMap((entry: unknown) =>
    typeof entry === "object" &&
    entry !== null &&
    "ai" in entry &&
    "role" in entry &&
    entry.ai === "oolite-traderAI.js" &&
    typeof entry.role === "string"
      ? [entry.role]
      : [],
  );
}

/** The start of `tree` on calm-dock's lone trader at its start tick. */
function startOf(tree: string) {
  return replayEval(
    loadAiFixture("trader/calm-dock"),
    { kind: "point", ship: 1, tick: 0, params: { tree } },
    (ctx) => {
      startPriority(ctx, TREE_STARTS);
      return { flag: (name: TreeFlag) => treeFlag(ctx, name) };
    },
  );
}

/**
 * caution-scan's world with ship 2 in the role `role`, a smuggler-dislike
 * category holding the police role, and enough draws for the start, the scan
 * offset and a trade-station pick.
 */
function cautionWorld(role: string): AiFixture {
  const fixture = loadAiFixture("trader/caution-scan");
  return {
    ...fixture,
    facts: {
      ...fixture.facts,
      ships: fixture.facts.ships.map((s) =>
        s.id === 2 ? { ...s, primaryRole: role } : s,
      ),
      roleCategories: {
        ...fixture.facts.roleCategories,
        "oolite-smuggler-dislike": ["police", "interceptor", "wingman"],
      },
    },
    draws: [{ ship: 1, values: [0.25, 0.5, 0.375, 0.5, 0.5, 0.5] }],
  };
}

/** Every docking message Oolite's station can give (`oolite-priorityai.js:2967-3011`). */
const MESSAGES = [
  "APPROACH",
  "BACK_OFF",
  "APPROACH_COORDINATES",
  "HOLD_POSITION",
  "TRY_AGAIN_LATER",
  "TOO_BIG_TO_DOCK",
  "DOCKING_REFUSED",
] as const;

/** One generated case over losing-flees' world (#1 the trader, #2 a pirate, #100 the station). */
interface Case {
  readonly self: EntityId;
  readonly started: boolean;
  readonly params: Record<string, ParamValue>;
  readonly target: EntityId;
  readonly hostile: boolean;
  readonly scanner: readonly EntityId[];
  readonly mainStation: EntityId;
  readonly inRange: readonly number[];
  readonly fuel: number;
  readonly motor: boolean;
  readonly home: number;
  readonly hazard: EntityId;
  readonly docking: (typeof MESSAGES)[number] | null;
  readonly exit: boolean;
  readonly draws: readonly number[];
  readonly tick: number;
  readonly threat: number;
  /** The pirate reach's reads (plan 23.1-15): the damage, the odometer and a location. */
  readonly damage: number;
  readonly travelled: number;
  readonly location: readonly [number, number, number];
}

const idArb = fc.constantFrom<EntityId>(0, 1, 2, 100, 999);

/** A param value of any shape, as `priority-state.property.test.ts` generates them. */
const anyParam = fc.oneof(
  fc.anything(),
  fc.double(),
  fc.array(fc.oneof(fc.double(), fc.integer(), fc.string())),
  fc.array(fc.integer({ min: -2, max: 200 })),
);

/** Any packed state: arbitrary params through the decoder and encoder (`readState`, `writeState`). */
const paramsArb: fc.Arbitrary<Record<string, ParamValue>> = fc
  .dictionary(fc.constantFrom(...PRIORITY_PARAM_KEYS), anyParam)
  .map((raw) => {
    const out: Record<string, ParamValue> = {};
    writeState(out, readState(raw as Record<string, ParamValue>));
    return out;
  });

const caseArb: fc.Arbitrary<Case> = fc.record({
  self: fc.constantFrom<EntityId>(1, 2),
  started: fc.boolean(),
  params: paramsArb,
  target: idArb,
  hostile: fc.boolean(),
  scanner: fc.array(idArb),
  mainStation: idArb,
  inRange: fc.array(fc.integer({ min: -1, max: 255 })),
  fuel: fc.nat({ max: 70 }),
  motor: fc.boolean(),
  home: fc.integer({ min: -1, max: 255 }),
  hazard: idArb,
  docking: fc.option(fc.constantFrom(...MESSAGES), { nil: null }),
  exit: fc.boolean(),
  draws: fc.array(
    fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true }),
    { minLength: 1 },
  ),
  tick: fc.integer({ min: 0, max: 1_000_000 }),
  threat: fc.double({ noNaN: true }),
  damage: fc.nat({ max: 4 }),
  travelled: fc.double({ min: 0, max: 1e6, noNaN: true }),
  location: fc.tuple(
    fc.double({ min: -1e6, max: 1e6, noNaN: true }),
    fc.double({ min: -1e6, max: 1e6, noNaN: true }),
    fc.double({ min: -1e6, max: 1e6, noNaN: true }),
  ),
});

const LOSING = loadAiFixture("trader/losing-flees");

/** The case's view: losing-flees' facts at the case's tick, the generated facts over them. */
function viewOf(c: Case): WorldView {
  const view = fakeView(LOSING, c.tick);
  return {
    ...view,
    ship: (id) => {
      const s = view.ship(id);
      return s !== undefined && id === c.self
        ? { ...s, targetId: c.target }
        : s;
    },
    hasHostileTarget: () => c.hostile,
    scanner: () => c.scanner,
    mainStation: () => c.mainStation,
    systemsInRange: () => c.inRange,
    fuel: () => c.fuel,
    hyperspaceMotor: () => c.motor,
    systems: () => ({ home: c.home, destination: -1 }),
    courseHazard: () => c.hazard,
    threatAssessment: () => c.threat,
    damageAssessment: () => c.damage,
    distanceTravelled: () => c.travelled,
    locationFromCode: () => {
      const [x, y, z] = c.location;
      return { x, y, z };
    },
  };
}

/** The case's component of `tree`: unstarted, or started with the generated state. */
function componentOf(c: Case, tree: string): AiComponent {
  const params: Record<string, ParamValue> = c.started
    ? { ...c.params, tree }
    : { tree };
  return { aiKey: "priority", params, wakeTick: 0, nextThinkTick: c.tick };
}

/** The station's answer of the case: the message at a point 1 km out. */
function answerOf(c: Case): DockingInstructions | null {
  if (c.docking === null) return null;
  const answer: unknown = {
    aiMessage: c.docking,
    destination: { x: 0, y: 0, z: -1000 },
    speed: 100,
    range: 500,
    matchRotation: false,
    dockingStage: 4,
  };
  return answer as DockingInstructions;
}

/** The case's context for `tree`, with a control that records every call and answers as the case says. */
function contextOf(
  c: Case,
  tree: string,
): { readonly ctx: AiContext; readonly calls: readonly ReplayCall[] } {
  const calls: ReplayCall[] = [];
  const answers: Readonly<Record<string, unknown>> = {
    requestDockingInstructions: answerOf(c),
    exitSystem: c.exit,
    offerToEscort: false,
  };
  const ctl = new Proxy({} as AiContext["ctl"], {
    get(_target, member) {
      if (typeof member !== "string") return undefined;
      return (...args: unknown[]) => {
        calls.push({ member, args });
        return answers[member];
      };
    },
  });
  let next = 0;
  return {
    ctx: {
      self: c.self,
      view: viewOf(c),
      ctl,
      ai: componentOf(c, tree),
      random: () => {
        const value = c.draws[next % c.draws.length] ?? 0;
        next += 1;
        return value;
      },
    },
    calls,
  };
}

/** The priority keys of `params`. */
function priorityKeys(
  params: Record<string, ParamValue>,
): Record<string, ParamValue> {
  return Object.fromEntries(
    Object.entries(params).filter(([key]) =>
      (PRIORITY_PARAM_KEYS as readonly string[]).includes(key),
    ),
  );
}

/** `params` decoded and encoded again: equal to its priority keys when it is a valid state. */
function reEncoded(
  params: Record<string, ParamValue>,
): Record<string, ParamValue> {
  const out: Record<string, ParamValue> = {};
  writeState(out, readState(params));
  return out;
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
