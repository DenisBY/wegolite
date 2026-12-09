// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The leader role of every tree is the one its Oolite script sets (plan 25-10).
 *
 * `configurationAppointGroupLeader` gives a new group leader the role in
 * `oolite_leaderRole` (`oolite-priorityai.js:4761-4765`, pin 7437f22). The port
 * keeps it as `leaderRole` in `TREE_CONSTANTS`. The expected roles come from
 * the recorded fixtures: an evaluation records the script's parameters, so a
 * ship whose script sets the parameter shows it there.
 *
 * The guard fails when a tree whose script sets the parameter has no
 * `leaderRole`, has another one, or has one that its script does not set. It
 * judges only the trees that a fixture records.
 */

import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// The composition root first: it imports every leaf table in its order.
import { PRIORITY_TABLES } from "../../src/sim/ai/priority.js";
import { TREE_CONSTANTS } from "../../src/sim/ai/priority/flags.js";
import type { AiFixture, AiValue } from "../oracles/ai/schema.js";
import { loadFixtures } from "../sim/ai/priority/eval-replay.js";
import { escortTreeOf, lawTreeOf } from "../sim/ai/priority/replay.js";

const PARAMETER = "oolite_leaderRole";

/** The leader role of a tree: null for none. */
type LeaderRoles = ReadonlyMap<string, string | null>;

/** A recorded parameter as a role; an absent one is none. */
function roleOf(value: AiValue | undefined): string | null {
  return typeof value === "string" ? value : null;
}

/** The leader role the recorded scripts set, by the tree of the port. */
function recordedLeaderRoles(fixtures: readonly AiFixture[]): LeaderRoles {
  const roles = new Map<string, string | null>();
  for (const fixture of fixtures) {
    const lawTree = lawTreeOf(fixture);
    for (const ship of fixture.facts.ships) {
      const tree = escortTreeOf(ship) ?? lawTree(ship);
      if (tree === undefined || !Object.hasOwn(PRIORITY_TABLES.trees, tree)) {
        continue;
      }
      for (const entry of fixture.trace) {
        if (entry.type !== "wake" || entry.ship !== ship.id) continue;
        const after = fixture.trace.slice(fixture.trace.indexOf(entry));
        const first = after.find(
          (e) => e.type === "eval" && e.ship === ship.id,
        );
        if (first?.type !== "eval") continue;
        roles.set(tree, roleOf(first.entry.parameters[PARAMETER]));
        break;
      }
    }
  }
  return roles;
}

/** What differs between the recorded leader roles and the port's, one line each. */
function leaderRoleViolations(
  recorded: LeaderRoles,
  constants: typeof TREE_CONSTANTS,
): string[] {
  return [...recorded].flatMap(([tree, want]) => {
    const got = constants[tree]?.leaderRole ?? null;
    return got === want
      ? []
      : [
          `tree ${tree}: leaderRole ${String(got)}, but its script sets ${PARAMETER} to ${String(want)}`,
        ];
  });
}

const FIXTURES = loadFixtures(
  readdirSync(join(process.cwd(), "tests/oracles/ai/fixtures"), {
    withFileTypes: true,
  })
    .filter((entry) => entry.isDirectory() && entry.name !== "station")
    .map((entry) => entry.name),
);

const RECORDED = recordedLeaderRoles(FIXTURES);

describe("the leader role of a tree (configurationAppointGroupLeader, :4761-4765)", () => {
  it("should be the one the tree's script sets, over every recorded tree", () => {
    // Act / Assert
    expect(leaderRoleViolations(RECORDED, TREE_CONSTANTS)).toEqual([]);
  });

  it("should be recorded for the police trees and for trees whose script sets none", () => {
    // Act
    const set = [...RECORDED].filter(([, role]) => role !== null);

    // Assert: `oolite-policeAI.js:41`, `:47`, `:54` is the only script.
    expect(Object.fromEntries(set)).toEqual({
      police: "police",
      "police-station-patrol": "police-station-patrol",
      "police-witchpoint-patrol": "police-witchpoint-patrol",
    });
    expect(RECORDED.get("trader")).toBeNull();
    expect(RECORDED.get("escort")).toBeNull();
    expect(RECORDED.get("pirate")).toBeNull();
    expect(RECORDED.get("hunter")).toBeNull();
    expect(RECORDED.get("defense-ship")).toBeNull();
  });

  it("should fail when a tree whose script sets the role has none (mutation)", () => {
    // Arrange
    const police = TREE_CONSTANTS["police"];
    if (police === undefined) throw new Error("no police constants");

    // Act
    const found = leaderRoleViolations(RECORDED, {
      ...TREE_CONSTANTS,
      police: { ...police, leaderRole: null },
    });

    // Assert
    expect(found).toEqual([
      "tree police: leaderRole null, but its script sets oolite_leaderRole to police",
    ]);
  });

  it("should fail when a tree has a role its script does not set (mutation)", () => {
    // Arrange
    const pirate = TREE_CONSTANTS["pirate"];
    if (pirate === undefined) throw new Error("no pirate constants");

    // Act
    const found = leaderRoleViolations(RECORDED, {
      ...TREE_CONSTANTS,
      pirate: { ...pirate, leaderRole: "pirate" },
    });

    // Assert
    expect(found).toEqual([
      "tree pirate: leaderRole pirate, but its script sets oolite_leaderRole to null",
    ]);
  });
});
