// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The shuttle tree against the oracle, whole (Phase 32 plan 32-06, AI-17):
 * every shuttle fixture replays through the priority module tick by tick
 * (`replayTimeline`, `./replay.ts`), think by think, in Wegolite's frame, with
 * no think excluded and no residual. Every expected value comes from the
 * fixtures, recorded by running Oolite's `oolite-priorityai.js` and
 * `oolite-shuttleAI.js` (pin 7437f22) for an escape capsule; none comes from
 * running the port.
 *
 * The scenarios: the destination choice with the station near
 * (`select-station`), the planet near (`select-planet`), the planet just
 * inside the near list's five planet radii (`select-near-edge`) and nothing
 * to choose (`no-destination`); the docking and landing entries
 * (`dock-near-station`, `land-near-planet`); the flight from an attacker
 * (`flee-combat`) and from a hostile station (`hostile-station`).
 */

import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  commsRole,
  playerRoleKnown,
  readSlot,
} from "../../../../src/sim/ai/priority/state.js";
import type { EntityId } from "../../../../src/sim/world/ids.js";
import {
  divergenceLine,
  FAKE_PLANET_ID,
  loadAiFixture,
  oracleThinks,
  replayTimeline,
  shuttleTreeOf,
} from "./replay.js";
import type { TimelineResult } from "./replay.js";

const FIXTURE_ROOT = join(process.cwd(), "tests/oracles/ai/fixtures");

const IDS: readonly string[] = readdirSync(join(FIXTURE_ROOT, "shuttle"))
  .filter((name) => name.endsWith(".json"))
  .map((name) => `shuttle/${name.slice(0, -".json".length)}`)
  .sort();

/** The main station of the scenarios (`tools/ai-harness/ai-record.ts`, `MAIN_STATION`). */
const STATION: EntityId = 100;

/** Replay a shuttle fixture whole, in Wegolite's frame. */
function replay(id: string): TimelineResult {
  return replayTimeline(loadAiFixture(id), {
    treeOf: shuttleTreeOf,
    frame: "wegolite",
  });
}

/** The selected station and planet of the replayed capsule after the run. */
function selectionOf(result: TimelineResult): {
  station: EntityId | null;
  planet: EntityId | null;
} {
  const ai = result.components.get(1);
  if (ai === undefined) throw new Error("ship 1 was not replayed");
  return {
    station: readSlot(ai.params, "stn"),
    planet: readSlot(ai.params, "pln"),
  };
}

describe("every shuttle fixture replays whole", () => {
  it("should have one case per fixture file under shuttle/", () => {
    expect(IDS).toEqual([
      "shuttle/dock-near-station",
      "shuttle/flee-combat",
      "shuttle/hostile-station",
      "shuttle/land-near-planet",
      "shuttle/no-destination",
      "shuttle/select-near-edge",
      "shuttle/select-planet",
      "shuttle/select-station",
    ]);
  });

  it.each(IDS)(
    "should replay %s think by think with no divergence and no residual",
    (id) => {
      // Arrange
      const fixture = loadAiFixture(id);

      // Act
      const result = replay(id);

      // Assert
      expect(divergenceLine(result)).toBe("none");
      expect(result.residuals).toEqual([]);
      expect(result.queuedSelf).toEqual([]);
      expect(result.excluded).toEqual([]);
      // Every think of the capsule is compared: no oracle think is left out.
      expect(result.unreplayed).toEqual([]);
      expect(result.compared).toHaveLength(oracleThinks(fixture).length);
      expect(result.compared.length).toBeGreaterThanOrEqual(2);
    },
  );

  it.each(IDS)(
    "should give the capsule of %s the comms role escapepod and leave the player's role unknown",
    (id) => {
      // Act
      const ai = replay(id).components.get(1);

      // Assert: the script's primary role test (`oolite-shuttleAI.js:37-40`).
      expect(ai === undefined ? undefined : commsRole(ai)).toBe("escapepod");
      expect(ai === undefined ? undefined : playerRoleKnown(ai)).toBe(false);
    },
  );
});

describe("the destination a replayed capsule is left with", () => {
  it.each<[id: string, station: EntityId | null, planet: EntityId | null]>([
    ["shuttle/select-station", STATION, null],
    ["shuttle/select-planet", null, FAKE_PLANET_ID],
    // Four and a half planet radii out: the planet is still on the near list
    // (`oolite-priorityai.js:4284`), so the recorded draw of 0.75 takes it. A
    // near list of four radii would make it take the station.
    ["shuttle/select-near-edge", null, FAKE_PLANET_ID],
    ["shuttle/no-destination", null, null],
  ])("should end %s with station %s and planet %s", (id, station, planet) => {
    // Act
    const result = replay(id);

    // Assert
    expect(divergenceLine(result)).toBe("none");
    expect(selectionOf(result)).toEqual({ station, planet });
  });
});
