// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The replay harness's `fakeView` answers the members plan 23-34 added from
 * the fixture's facts (the recorder's own values), so a later replay reads
 * them as the oracle saw them. Expected values are the fixtures' recorded
 * facts.
 */

import { describe, expect, it } from "vitest";

import {
  setPlayerRole,
  writeConstructorState,
} from "../../../../src/sim/ai/priority/state.js";
import { createPriorityAi } from "../../../../src/sim/ai/priority.js";
import type { AiComponent } from "../../../../src/sim/ai/types.js";
import { fakeView, loadAiFixture } from "./replay.js";

describe("fakeView over escort/mother-attacked", () => {
  const fixture = loadAiFixture("escort/mother-attacked");
  const view = fakeView(fixture, 0);

  it("should answer the alert condition the recorder logged", () => {
    // Act / Assert
    expect(view.alertCondition(1)).toBe(3);
    expect(view.alertCondition(2)).toBe(1);
  });

  it("should answer hostile targets and fleeing from the facts", () => {
    // Act / Assert
    expect(view.hasHostileTarget(1)).toBe(true);
    expect(view.hasHostileTarget(2)).toBe(false);
    expect(view.isFleeing(1)).toBe(false);
  });

  it("should answer the mother's escorts, capacity and defense targets", () => {
    // Act / Assert
    expect(view.escortsOf(1)).toEqual([2, 3]);
    expect(view.maxEscorts(1)).toBe(2);
    expect(view.defenseTargets(1)).toEqual([4]);
    expect(view.escortsOf(2)).toEqual([]);
  });

  it("should answer the player's role weights and score", () => {
    // Act / Assert
    expect(view.playerRoleWeights()).toEqual(
      Array.from({ length: 8 }, () => "player-unknown"),
    );
    expect(view.playerScore()).toBe(0);
  });

  it("should answer the empty values for an id the facts do not hold", () => {
    // Act / Assert
    expect(view.alertCondition(99)).toBe(0);
    expect(view.defenseTargets(99)).toEqual([]);
    expect(view.escortsOf(99)).toEqual([]);
    expect(view.maxEscorts(99)).toBe(0);
    expect(view.sharedParam(99, "prole")).toBeUndefined();
  });
});

describe("fakeView over group/shared-player-role", () => {
  const fixture = loadAiFixture("group/shared-player-role");

  it("should list the facts group's members", () => {
    // Act / Assert
    expect(fakeView(fixture, 0).groupMembers(7)).toEqual([1, 2, 3]);
  });

  it("should read another ship's shared state from the component the replay holds for it", () => {
    // Arrange
    const leader = startedComponent();
    setPlayerRole(leader, "player-unknown");
    const view = fakeView(fixture, 0, new Map([[1, leader]]));

    // Act / Assert
    expect(view.sharedParam(1, "prole")).toBe("player-unknown");
    expect(view.sharedParam(2, "prole")).toBeUndefined();
  });

  it("should answer undefined for a held component that has not started", () => {
    // Arrange
    const view = fakeView(
      fixture,
      0,
      new Map([[1, createPriorityAi("trader", 0)]]),
    );

    // Act / Assert
    expect(view.sharedParam(1, "crp")).toBeUndefined();
  });
});

// Helpers

function startedComponent(): AiComponent {
  const ai = createPriorityAi("trader", 0);
  writeConstructorState(ai, 7_200);
  return ai;
}
