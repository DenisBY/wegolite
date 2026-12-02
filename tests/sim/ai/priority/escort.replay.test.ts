// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The escort tree against the oracle, whole (Phase 23 plan 23-33; AI-02
 * criterion 1, the escort half): the startup pair in both id orders and every
 * escort and group fixture replay through the priority module tick by tick
 * (`replayTimeline`, `./replay.ts`), think by think, under plan 23-23's
 * comparison unit. Every expected value comes from the fixtures, recorded by
 * running Oolite's `oolite-priorityai.js`, `oolite-traderAI.js` and
 * `oolite-escortAI.js` (pin 7437f22); none comes from running the port.
 */

import { describe, expect, it } from "vitest";

import { readSharedParam } from "../../../../src/sim/world/view-impl.js";
import {
  playerRole,
  playerRoleKnown,
} from "../../../../src/sim/ai/priority/state.js";
import { traderTreeFor } from "../../../../src/sim/ai/priority/trees.js";
import type { ShipFacts } from "../../../oracles/ai/schema.js";
import { loadAiFixture, replayTimeline } from "./replay.js";
import type { TimelineResult } from "./replay.js";

describe("the escort and its leader start in both id orders and fly formation (Task 1, tracer)", () => {
  it.each([
    "group/startup-leader-first",
    "group/startup-escort-first",
    "escort/formation",
  ])("should replay %s whole with no divergence and no residual", (id) => {
    // Arrange
    const fixture = loadAiFixture(id);

    // Act
    const result = replayTimeline(fixture, { treeOf: escortTreeOf });

    // Assert
    expect(divergenceLine(result)).toBe("none");
    expect(result.residuals).toEqual([]);
    expect(result.compared.map((t) => [t.ship, t.kind, t.tick])).toEqual(
      fixture.trace.flatMap((e) =>
        e.type === "start" || e.type === "wake"
          ? [[e.ship, e.type, e.tick]]
          : [],
      ),
    );
  });

  it("should draw the escort's own role when it starts before its leader, and copy the leader's when it starts after", () => {
    // Arrange: the draws each fixture recorded per ship at the start.
    const leaderFirst = loadAiFixture("group/startup-leader-first");
    const escortFirst = loadAiFixture("group/startup-escort-first");

    // Act
    const draws = (fixtureId: string, ship: number) =>
      loadAiFixture(fixtureId).trace.filter(
        (e) => e.type === "draw" && e.ship === ship,
      ).length;
    const lf = replayTimeline(leaderFirst, { treeOf: escortTreeOf });
    const ef = replayTimeline(escortFirst, { treeOf: escortTreeOf });

    // Assert: leader-first, the escort (2) draws only its wake; escort-first,
    // the escort (1) draws its role and its wake.
    expect(draws("group/startup-leader-first", 2)).toBe(1);
    expect(draws("group/startup-escort-first", 1)).toBe(2);
    expect(lf.divergence).toBeNull();
    expect(ef.divergence).toBeNull();
    const roleOf = (r: TimelineResult, ship: number) => {
      const ai = r.components.get(ship);
      return ai === undefined ? undefined : playerRole(ai);
    };
    expect(roleOf(lf, 2)).toBe(roleOf(lf, 1));
    for (const r of [lf, ef]) {
      for (const ai of r.components.values()) {
        expect(playerRoleKnown(ai)).toBe(false);
      }
    }
  });

  it("should fail the escort-first start when sharedParam answers for a leader that has not started (mutation)", () => {
    // Arrange: a view rule that reads an unstarted component as started
    // (the D-23 guard dropped), through the components the replay holds.
    const fixture = loadAiFixture("group/startup-escort-first");
    const readShared: typeof readSharedParam = (ai, key) =>
      ai === undefined || ai === null
        ? undefined
        : readSharedParam(
            { ...ai, params: { ...ai.params, __ltcache: 0 } },
            key,
          );

    // Act
    const result = replayTimeline(fixture, {
      treeOf: escortTreeOf,
      readShared,
    });

    // Assert: the escort copies the leader's undecided role and makes the
    // leader draw, where the oracle's escort draws its own.
    expect(result.divergence).toMatchObject({ tick: 0, ship: 1 });
    expect(result.divergence?.site).toBe("cross-ship effects");
  });
});

// Helpers

/** The tree a fixture ship runs: a trader's by its role, an escort's the escort tree. */
function escortTreeOf(ship: ShipFacts): string | undefined {
  if (ship.role === "trader") return traderTreeFor(ship.primaryRole);
  if (ship.role === "escort") return "escort";
  return undefined;
}

/** The first divergence on one line ("none" without one). */
function divergenceLine(result: TimelineResult): string {
  const d = result.divergence;
  return d === null
    ? "none"
    : `tick ${String(d.tick)} ship ${String(d.ship)} ${d.site}: ${JSON.stringify(d.got)} != ${JSON.stringify(d.want)}`;
}
