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
  AiFixtureSchema,
  type AiFixture,
  type ShipFacts,
} from "../../../oracles/ai/schema.js";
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

describe("fakeView.randomSpatial over trader/sun-skim (plan 30-10)", () => {
  /** A draw source that fails the test if the replay draws from it. */
  const noDraw = (): number => {
    throw new Error("the replay view drew from the caller's stream");
  };

  it("should answer the recorded Vector3D.random() vector without drawing", () => {
    // Arrange
    const view = fakeView(loadAiFixture("trader/sun-skim"), 0);

    // Act / Assert: the recorder's answer, [0.3, -0.6, 0.2].
    expect(view.randomSpatial(noDraw)).toEqual({ x: 0.3, y: -0.6, z: 0.2 });
  });

  it("should throw naming the fixture when the recorder gave no vector", () => {
    // Arrange
    const view = fakeView(loadAiFixture("pirate/interceptor-patrol-over"), 0);

    // Act / Assert
    expect(() => view.randomSpatial(noDraw)).toThrow(
      /pirate\/interceptor-patrol-over.*Vector3D\.random/,
    );
  });
});

// Plan 23.1-24 (owner decision 2026-12-05, "as in Oolite"; R13-M1, R14-M2):
// `groupMembers` and `escortsOf` list their members in the recording
// harness's order, Oolite's `OOShipGroup` array. A ship that leaves is
// swap-removed: the list's last member takes its index (`OOShipGroup.m:285`).

describe("fakeView.groupMembers over pirate/fighter-leader-dies", () => {
  const fixture = loadAiFixture("pirate/fighter-leader-dies");

  it("should list the pack in its recorded order while the leader lives", () => {
    // Act / Assert
    expect(fakeView(fixture, 199).groupMembers(9)).toEqual([1, 2, 3]);
  });

  it("should move the last member into the dead leader's slot", () => {
    // Act / Assert
    expect(fakeView(fixture, 200).groupMembers(9)).toEqual([3, 2]);
  });
});

describe("fakeView group order over escort/mother-killed", () => {
  const fixture = loadAiFixture("escort/mother-killed");

  it("should list the escort group as the mother, then her escorts, while she lives", () => {
    // Act
    const view = fakeView(fixture, 199);

    // Assert
    expect(view.groupMembers(1)).toEqual([1, 2, 3]);
    expect(view.escortsOf(1)).toEqual([2, 3]);
  });

  it("should move the last escort into the dead mother's slot", () => {
    // Act
    const view = fakeView(fixture, 200);

    // Assert
    expect(view.groupMembers(1)).toEqual([3, 2]);
    expect(view.escortsOf(1)).toEqual([]);
  });
});

describe("fakeView.escortsOf after an escort's death (fixture A)", () => {
  const fixture = escortDiesFixture();

  it("should list the mother's escorts in the facts' order before the death", () => {
    // Act / Assert
    expect(fakeView(fixture, 9).escortsOf(1)).toEqual([2, 3, 5]);
  });

  it("should move the last escort into the dead escort's slot", () => {
    // Act
    const view = fakeView(fixture, 10);

    // Assert
    expect(view.escortsOf(1)).toEqual([5, 3]);
    expect(view.groupMembers(1)).toEqual([1, 5, 3]);
  });
});

describe("fakeView.escortsOf after an escorts change (fixture B)", () => {
  const fixture = escortsChangeFixture();

  it("should keep the swapped order before the change", () => {
    // Act / Assert
    expect(fakeView(fixture, 19).escortsOf(1)).toEqual([5, 3]);
  });

  it("should reset the list to the changed escorts, in their order", () => {
    // Act / Assert
    expect(fakeView(fixture, 20).escortsOf(1)).toEqual([3, 5]);
  });
});

describe("fakeView.groupMembers after one change resets the escorts and kills the mother (fixture C)", () => {
  it("should apply the escorts reset before the mother's removal", () => {
    // Arrange
    const fixture = escortsChangeAndDeathFixture();

    // Act / Assert: the reset [1, 3, 5], then the mother's swap.
    expect(fakeView(fixture, 20).groupMembers(1)).toEqual([5, 3]);
  });
});

describe("fakeView.escortsOf for a mother in a facts group (fixture D)", () => {
  const fixture = factsGroupMotherFixture();

  it("should list her escorts in the facts' order before an escort dies", () => {
    // Act
    const view = fakeView(fixture, 99);

    // Assert
    expect(view.escortsOf(1)).toEqual([4, 5, 6]);
    expect(view.groupMembers(9)).toEqual([1, 2, 3]);
  });

  it("should swap her last escort into the dead escort's slot and leave the facts group alone", () => {
    // Act
    const view = fakeView(fixture, 100);

    // Assert
    expect(view.escortsOf(1)).toEqual([6, 5]);
    expect(view.groupMembers(9)).toEqual([1, 2, 3]);
  });
});

// Helpers for the order cases

function shipOf(fixture: AiFixture, id: number): ShipFacts {
  const found = fixture.facts.ships.find((s) => s.id === id);
  if (found === undefined) {
    throw new Error(`${fixture.scenario.id}: no ship #${String(id)}`);
  }
  return found;
}

/**
 * Fixture A, derived from `escort/mother-attacked` (mother #1 with escorts
 * [2, 3], ship #4 groupless, no changes): ship #5 is a copy of escort #3
 * (no body of the fixture has id 5), the mother's `escorts` become
 * [2, 3, 5], and a change kills escort #2 at tick 10, so the mother's list
 * loses a member that is not its last.
 */
function escortDiesFixture(): AiFixture {
  const base = loadAiFixture("escort/mother-attacked");
  return AiFixtureSchema.parse({
    ...base,
    facts: {
      ...base.facts,
      ships: [
        ...base.facts.ships.map((s) =>
          s.id === 1 ? { ...s, escorts: [2, 3, 5] } : s,
        ),
        { ...shipOf(base, 3), id: 5 },
      ],
    },
    changes: [...base.changes, { tick: 10, ship: 2, status: "STATUS_DEAD" }],
  });
}

/**
 * Fixture B, fixture A plus a change of the mother #1 at tick 20 that sets
 * her `escorts` to [3, 5], so her list, [1, 5, 3] after #2's death, is reset
 * to the founder and the new escorts (`ai-host.ts:1941-1968`).
 */
function escortsChangeFixture(): AiFixture {
  const a = escortDiesFixture();
  return AiFixtureSchema.parse({
    ...a,
    changes: [...a.changes, { tick: 20, ship: 1, escorts: [3, 5] }],
  });
}

/**
 * Fixture C, fixture A plus one change of the mother #1 at tick 20 carrying
 * both `escorts` [3, 5] and `STATUS_DEAD`, to pin the order within one
 * change: the harness applies the `escorts` reset before the status
 * (`ai-host.ts:2456-2470`), so [1, 3, 5] loses its founder to read [5, 3];
 * the reverse order reads [3, 5].
 */
function escortsChangeAndDeathFixture(): AiFixture {
  const a = escortDiesFixture();
  return AiFixtureSchema.parse({
    ...a,
    changes: [
      ...a.changes,
      { tick: 20, ship: 1, escorts: [3, 5], status: "STATUS_DEAD" },
    ],
  });
}

/**
 * Fixture D, derived from `pirate/fighter-leader-dies` (ships #1 to #3 in
 * facts group 9, led by #1, who dies at tick 200): ships #4, #5 and #6 are
 * copies of #3 with `group` null (no body of the fixture has those ids), the
 * leader #1's `escorts` become [4, 5, 6], the shape of a populated pirate
 * leader that leads its pack group and keeps its own escort group
 * (`oolite-populator.js:1811-1812`, `ShipEntity.m:5991-5998`), and a change
 * kills escort #4 at tick 100.
 */
function factsGroupMotherFixture(): AiFixture {
  const base = loadAiFixture("pirate/fighter-leader-dies");
  const copy = shipOf(base, 3);
  return AiFixtureSchema.parse({
    ...base,
    facts: {
      ...base.facts,
      ships: [
        ...base.facts.ships.map((s) =>
          s.id === 1 ? { ...s, escorts: [4, 5, 6] } : s,
        ),
        { ...copy, id: 4, group: null },
        { ...copy, id: 5, group: null },
        { ...copy, id: 6, group: null },
      ],
    },
    changes: [...base.changes, { tick: 100, ship: 4, status: "STATUS_DEAD" }],
  });
}
