// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The replay harness's `fakeView` answers the members plan 23-34 added from
 * the fixture's facts (the recorder's own values), so a later replay reads
 * them as the oracle saw them. Expected values are the fixtures' recorded
 * facts.
 *
 * Plan 23-38 adds `threatAssessment` (the recorded engine answers, checked
 * against the recorded call entries), `ShipView.maxSpeed`, the role-category
 * lookups and the scanner's unpowered skip (`ShipEntity.m:8486-8526`).
 */

import { describe, expect, it } from "vitest";

import {
  setPlayerRole,
  writeConstructorState,
} from "../../../../src/sim/ai/priority/state.js";
import { createPriorityAi } from "../../../../src/sim/ai/priority.js";
import type { AiComponent } from "../../../../src/sim/ai/types.js";
import {
  FAKE_PLANET_ID,
  FAKE_PLAYER_ID,
  fakeView,
  loadAiFixture,
} from "./replay.js";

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

describe("fakeView.threatAssessment", () => {
  it("should answer the trader's and the pirate's recorded full assessments at tick 1446", () => {
    // Arrange
    const view = fakeView(loadAiFixture("trader/losing-flees"), 1446);

    // Act
    const answers = [
      view.threatAssessment(1, true),
      view.threatAssessment(2, true),
    ];

    // Assert: the call entries of tick 1446 returned 4.1 and 3.3
    expect(answers).toEqual([4.1, 3.3]);
  });

  it("should answer the player's recorded quick assessment through the player's ship", () => {
    // Arrange
    const view = fakeView(loadAiFixture("core/player-threat"), 61);

    // Act
    const quick = view.threatAssessment(FAKE_PLAYER_ID, false);

    // Assert: the call entry of tick 61 returned 2.6
    expect(quick).toBe(2.6);
  });

  it("should throw, naming the fixture and the id, for a ship with no recorded answer", () => {
    // Arrange
    const view = fakeView(loadAiFixture("escort/scan-ignores-pod"), 0);

    // Act
    const read = () => view.threatAssessment(2, true);

    // Assert
    expect(read).toThrow(/escort\/scan-ignores-pod.*\b2\b/);
  });

  it("should throw for a station, which records no answer", () => {
    // Arrange
    const view = fakeView(loadAiFixture("escort/scan-ignores-pod"), 0);

    // Act
    const read = () => view.threatAssessment(100, false);

    // Assert
    expect(read).toThrow(/escort\/scan-ignores-pod.*\b100\b/);
  });

  it("should answer 0 for the planet and for an id the facts do not hold", () => {
    // Arrange
    const view = fakeView(loadAiFixture("escort/scan-ignores-pod"), 0);

    // Act
    const answers = [
      view.threatAssessment(FAKE_PLANET_ID, true),
      view.threatAssessment(99, false),
    ];

    // Assert
    expect(answers).toEqual([0, 0]);
  });
});

describe("fakeView over escort/scan-ignores-pod", () => {
  const fixture = loadAiFixture("escort/scan-ignores-pod");
  const view = fakeView(fixture, 0);

  it("should give a ship's view the facts' top speed", () => {
    // Act / Assert
    expect(view.ship(1)?.maxSpeed).toBe(370);
  });

  it("should read the role categories of the facts", () => {
    // Act
    const answers = [
      view.roleInCategory("pirate", "oolite-pirate"),
      view.roleInCategory("trader", "oolite-pirate"),
      view.roleInCategory("pirate", "oolite-bounty-hunter"),
      view.shipInRoleCategory(1, "oolite-escort"),
      view.shipInRoleCategory(1, "oolite-pirate"),
      view.shipInRoleCategory(1, "oolite-bounty-hunter"),
    ];

    // Assert
    expect(answers).toEqual([true, false, false, true, false, false]);
  });

  it("should leave the cargo pod out of the scanner when unpowered bodies are ignored", () => {
    // Act
    const all = view.scanner(1, false);
    const powered = view.scanner(1, true);

    // Assert: the call entry of tick 61 returned [#3]
    expect(all).toContain(2);
    expect(powered).not.toContain(2);
    expect(all).toEqual([2, 3]);
    expect(powered).toEqual([3]);
  });
});

// Helpers

function startedComponent(): AiComponent {
  const ai = createPriorityAi("trader", 0);
  writeConstructorState(ai, 7_200);
  return ai;
}

describe("fakeView.locationFromCode over pirate/interceptor-patrol-over (plan 23.1-08)", () => {
  const fixture = loadAiFixture("pirate/interceptor-patrol-over");
  const view = fakeView(fixture, 0);

  /** A draw source that fails the test if the replay draws from it. */
  const noDraw = (): number => {
    throw new Error("the replay view drew from the caller's stream");
  };

  it.each([
    ["LANE_WP", { x: 1200, y: -800, z: 150_000 }],
    ["LANE_PS", { x: -1500, y: 900, z: -300_000 }],
    ["LANE_WS", { x: 700, y: 1100, z: -400_000 }],
    ["WITCHPOINT", { x: 3000, y: -2000, z: 5000 }],
  ] as const)(
    "should answer the recorded %s point without drawing",
    (code, point) => {
      // Act / Assert
      expect(view.locationFromCode(code, noDraw)).toEqual(point);
    },
  );

  it("should throw naming the fixture for a code the recorder did not answer", () => {
    // Act / Assert
    expect(() => view.locationFromCode("STATION_AEGIS", noDraw)).toThrow(
      /pirate\/interceptor-patrol-over.*STATION_AEGIS/,
    );
  });
});
