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
 * from running the port.
 */

import { describe, expect, it } from "vitest";

import { PRIORITY_TABLES } from "../../../../src/sim/ai/priority.js";
import { setCommunicationsRole } from "../../../../src/sim/ai/priority/comms.js";
import { setPriorities } from "../../../../src/sim/ai/priority/engine.js";
import { loadAiFixture, replayTimeline } from "./replay.js";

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
        trader: (ctx: Parameters<typeof setPriorities>[0]) => {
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
