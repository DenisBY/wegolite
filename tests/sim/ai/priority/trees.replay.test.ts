// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The trader tree against the oracle, whole (Phase 23 plan 23-23; AI-02
 * criterion 1, the trader half): every core and trader fixture replays
 * through the priority module tick by tick (`replayTimeline`, `./replay.ts`),
 * think by think, under the comparison unit of review round 1: the walk and
 * behaviour, the draws, the ship sets and calls, the decoded parameters, the
 * handler set and the wake of one think, with what its own drain delivers.
 * Every expected value comes from the fixtures, recorded by running Oolite's
 * `oolite-priorityai.js` and `oolite-traderAI.js` (pin 7437f22); none comes
 * from running the port. The scenarios' synthetic functions are
 * re-implemented here exactly as `scenario.synthetic` defines them.
 *
 * The escort and group fixtures are plan 23-33's (the escort tree and the
 * D-16, D-21 and D-22 replays); the pirate fixtures wait for Phase 23.1, whose
 * trees they need (D-19).
 */

import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { PRIORITY_TABLES } from "../../../../src/sim/ai/priority.js";
import {
  communicate,
  setCommunicationsRole,
} from "../../../../src/sim/ai/priority/comms.js";
import { setPriorities } from "../../../../src/sim/ai/priority/engine.js";
import { applyHandlers } from "../../../../src/sim/ai/priority/handlers.js";
import {
  oddsAssessment,
  shipInRoleCategory,
} from "../../../../src/sim/ai/priority/helpers.js";
import { readSlot } from "../../../../src/sim/ai/priority/state.js";
import { traderTreeFor } from "../../../../src/sim/ai/priority/trees.js";
import type { AiContext } from "../../../../src/sim/ai/types.js";
import type { AiFixture } from "../../../oracles/ai/schema.js";
import { loadAiFixture, oracleThinks, replayTimeline } from "./replay.js";
import type {
  Residual,
  SyntheticFunctions,
  SyntheticScratch,
  TimelineExclusion,
  TimelineResult,
} from "./replay.js";

const FIXTURE_ROOT = join(process.cwd(), "tests/oracles/ai/fixtures");

/** The fixture families this plan replays whole. */
const REPLAYED_FAMILIES = ["core", "trader"] as const;

/** The families replayed elsewhere, with their owner. */
const ELSEWHERE: Readonly<Record<string, string>> = {
  escort:
    "plan 23-33: the escort tree and the escort replays, with the D-16, D-21 and D-22 replays",
  group: "plan 23-33: the group and startup-pair replays (D-16 delivery order)",
  pirate: "Phase 23.1: the pirate trees (D-19)",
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
  // The trader's two escorts run oolite-escortAI.js: plan 23-33's tree.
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

/** Replay a fixture whole with the scenario's functions and the pinned exclusions. */
function replay(fixture: AiFixture): TimelineResult {
  return replayTimeline(fixture, {
    synthetic: SYNTHETIC,
    exclusions: EXCLUSIONS[fixture.scenario.id] ?? [],
  });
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

describe("every core and trader fixture replays whole (Task 2)", () => {
  it("should have one case per fixture file under core/ and trader/", () => {
    // Arrange
    const files = REPLAYED_FAMILIES.flatMap((family) =>
      readdirSync(join(FIXTURE_ROOT, family)).filter((n) =>
        n.endsWith(".json"),
      ),
    );

    // Assert
    expect(IDS).toHaveLength(files.length);
    expect(IDS.length).toBeGreaterThanOrEqual(26);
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
        synthetic: SYNTHETIC,
        exclusions: EXCLUSIONS[id] ?? [],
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

  it("should name the escort and group fixtures as plan 23-33's and the pirate fixtures as Phase 23.1's", () => {
    // Arrange
    const families = readdirSync(FIXTURE_ROOT, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();

    // Assert
    expect(families).toEqual(
      [...REPLAYED_FAMILIES, ...Object.keys(ELSEWHERE)].sort(),
    );
    expect(ELSEWHERE["escort"]).toMatch(/23-33/);
    expect(ELSEWHERE["group"]).toMatch(/23-33/);
    expect(ELSEWHERE["pirate"]).toMatch(/23\.1/);
  });
});
