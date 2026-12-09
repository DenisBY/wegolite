// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Tripwire: a populated police ship flies a tree before the two groups of a
 * patrol's wingman are decided (plan 25-10; todo
 * `.planning/todos/pending/2026-12-09-patrol-wingmen-in-two-groups.md`).
 *
 * In Oolite the wingman of a patrol is a member of the patrol's group and of
 * the leader's escort group (`ShipEntity.m:11959-11963` at pin 7437f22), so
 * `oddsAssessment` counts it twice (`oolite-priorityai.js:1094-1131`).
 * Wegolite has one group per ship and counts it once. No player can meet the
 * difference while the populated police have no AI.
 *
 * The test is behavioural: it populates Lave with the AI on and looks at the
 * police there.
 */

import { describe, expect, it } from "vitest";

import { aiWorldTwin, treeOf } from "../helpers/ai-world.js";

const RULE =
  "a populated police ship flies a tree now, and the odds count the wingmen of a patrol once where Oolite counts them twice: " +
  "decide the todo .planning/todos/pending/2026-12-09-patrol-wingmen-in-two-groups.md (port it, or record the divergence), " +
  "then remove it and this guard";

describe("the wingmen of a populated patrol", () => {
  it("should fly no tree before the two groups of a wingman are decided", () => {
    // Arrange
    const { world } = aiWorldTwin();

    // Act
    const police = world.store.live.filter(
      (ship) => ship.scanClass === "CLASS_POLICE",
    );

    // Assert
    expect(police.length).toBeGreaterThan(0);
    expect(
      police.filter((ship) => treeOf(ship) !== null).map((ship) => ship.role),
      RULE,
    ).toEqual([]);
  });
});
