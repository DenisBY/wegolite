// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Tripwire: the main station does not replace a lost police patrol (D-02,
 * FIDELITY E-375, plan 25-13). Oolite's station script launches a patrol
 * ship every 60 s while it is calm and its group has none
 * (`behaviourStationLaunchPatrol`, `oolite-priorityai.js:3851-3878`;
 * `launchPatrol`, `StationEntity.m:1664-1712`, pin 7437f22); Wegolite ports
 * the entry's alert step and leaves the launch to Phase 26, with the
 * repopulation (todo `2026-12-08-station-patrol-replacement.md`).
 *
 * The guard fails, naming the todo:
 *
 * - when a file under `src/sim/` other than the sanitiser, the codec and the
 *   world's creation code writes `populator.nextTick` or `populator.rolls`
 *   (the repopulation is being built, and the patrol replacement goes with it);
 * - when a station launch names the role `police-station-patrol`: the
 *   station's queue takes that role (`STATION_PENDING_ROLES`), or a file that
 *   calls `launchFromStation` names it (the replacement is being built);
 * - when the todo is no longer pending.
 *
 * It keys on tokens, so it is a tripwire, not a proof. Each rule is held to a
 * planted sample, so the scan cannot go blind.
 */

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { listSrcFiles, withoutComments } from "./source-scan.js";
import { STATION_PENDING_ROLES } from "../../src/sim/world/world.js";

const REPO_ROOT = process.cwd();

const TODO = ".planning/todos/pending/2026-12-08-station-patrol-replacement.md";

/** The role of a station patrol ship (`oolite_stationPatrolRole`, `oolite-stationAI.js`). */
const PATROL_ROLE = "police-station-patrol";

/**
 * The files that may write the populator's clock: the sanitiser, the codec, the
 * creation code and the repopulation clock itself (plan 26-06 narrowed the
 * guard to let the clock in; plan 26-11 retires it with the patrol launch).
 */
const POPULATOR_WRITERS: readonly string[] = [
  "src/sim/world/sanitize.ts",
  "src/sim/world/serialize.ts",
  "src/sim/world/snapshot.ts",
  "src/sim/world/world.ts",
  "src/sim/world/population/repopulate.ts",
];

describe("station patrol replacement tripwire (D-02)", () => {
  it("should find the todo pending", () => {
    // Assert
    expect(
      existsSync(join(REPO_ROOT, TODO)),
      `${TODO} is no longer pending: remove this tripwire with the patrol replacement`,
    ).toBe(true);
  });

  it("should find no writer of the populator's clock outside the sanitiser, the codec and the creation code", () => {
    // Act
    const writers = simFiles()
      .filter((path) => !POPULATOR_WRITERS.includes(path))
      .filter((path) => writesPopulatorClock(codeOf(path)));

    // Assert
    expect(
      writers,
      `the repopulation is being built (${writers.join(", ")}): add the station's ` +
        `patrol replacement with it and close ${TODO}`,
    ).toEqual([]);
  });

  it("should find no station launch of the patrol role", () => {
    // Act
    const launchers = simFiles().filter((path) =>
      launchesPatrolRole(codeOf(path)),
    );

    // Assert
    const message =
      `a station launch names ${PATROL_ROLE}: finish the patrol replacement ` +
      `(FIDELITY E-375) and close ${TODO}`;
    expect(STATION_PENDING_ROLES, message).not.toContain(PATROL_ROLE);
    expect(launchers, message).toEqual([]);
  });

  it.each([
    ["world.populator.nextTick = tick + 1;", true],
    ["populator.rolls += 1;", true],
    ["world.populator.rolls++;", true],
    ["const next = world.populator.nextTick;", false],
    ["if (populator.rolls === 0) return;", false],
  ])("should judge %j a clock write: %s", (sample, expected) => {
    // Act
    const found = writesPopulatorClock(sample);

    // Assert
    expect(found).toBe(expected);
  });

  it.each([
    [
      'launchFromStation(world, port, player, { ...init, role: "police-station-patrol" }, tick);',
      true,
    ],
    [
      "launchFromStation(world, port, player, patrolInit(STATION_PATROL_ROLE), tick);",
      true,
    ],
    [
      'launchFromStation(world, port, player, { role: "police" }, tick);',
      false,
    ],
    ['patrol.primaryRole = "police-station-patrol";', false],
  ])("should judge %j a patrol launch: %s", (sample, expected) => {
    // Act
    const found = launchesPatrolRole(sample);

    // Assert
    expect(found).toBe(expected);
  });
});

// Helpers

/** The `.ts` files under `src/sim/`. */
function simFiles(): string[] {
  return listSrcFiles().filter((path) => path.startsWith("src/sim/"));
}

/** A file's code, comments blanked. */
function codeOf(path: string): string {
  return withoutComments(readFileSync(join(REPO_ROOT, path), "utf8"));
}

/** An assignment, a compound assignment or an increment of the populator's clock. */
function writesPopulatorClock(code: string): boolean {
  return /populator\s*\.\s*(nextTick|rolls)\s*(=(?!=)|[-+*/|&^]=|\+\+|--)/.test(
    code,
  );
}

/** Code that launches from the station and names the patrol role. */
function launchesPatrolRole(code: string): boolean {
  return (
    code.includes("launchFromStation(") &&
    (code.includes(PATROL_ROLE) || code.includes("STATION_PATROL_ROLE"))
  );
}
