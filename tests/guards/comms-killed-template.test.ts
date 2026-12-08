// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The kill-message tripwire (Phase 23 D-17).
 *
 * The priority AI's `standard_shipKilledOther` (`oolite-priorityai.js:5544-5576`,
 * `src/sim/ai/priority/responses.ts`) only tries the comms keys
 * `oolite_killedAlly`, `oolite_killedTarget`, `oolite_killedUncrewedTarget`,
 * `oolite_killedNonTarget` and `oolite_killedUncrewedNonTarget`. Neither
 * Oolite's `$commsSettings` (`:6674-6719`, `COMMS_SETTINGS`) nor the compiled
 * comms table holds a template for them, so no kill message reaches the
 * player today. The credit itself is settled (D11, the completed todo
 * `2026-11-18-mutual-kill-credit-symmetry.md`): two ships that kill each other
 * in one tick are credited to each other. What stays open is the notice: a
 * killer that dies in the same tick is never told, where Oolite tells the one
 * that dies second (FIDELITY E-302). The first template of that family makes
 * the difference audible: this guard fails then, so that it is decided first,
 * together with the reading of an allied or uncrewed victim that is already
 * gone from the view.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import { COMMS_SETTINGS } from "../../src/sim/ai/priority/comms.js";

const KILL_TODO =
  ".planning/todos/completed/2026-11-18-mutual-kill-credit-symmetry.md";

const RULE = `a kill-message template exists: decide the notice to a killer that dies in the same tick first (D-17), see ${KILL_TODO}`;

/** Whether `key` names a kill-message template, in Oolite's or the compiled spelling. */
function isKillTemplate(key: string): boolean {
  return (
    key.startsWith("oolite_killed") || key.startsWith("oolite-comms-killed")
  );
}

/** The kill-message keys among the comms table's keys and the settings' keys and templates. */
function killTemplates(
  tableKeys: readonly string[],
  settings: Readonly<
    Record<string, Readonly<Record<string, Readonly<Record<string, string>>>>>
  >,
): string[] {
  const settingKeys = Object.values(settings).flatMap((personalities) =>
    Object.values(personalities).flatMap((keys) => [
      ...Object.keys(keys),
      ...Object.values(keys),
    ]),
  );
  return [...tableKeys, ...settingKeys]
    .filter(isKillTemplate)
    .map((key) => `${key}: ${RULE}`);
}

const CommsTable = z.object({
  entries: z.array(z.object({ key: z.string() })),
});

/** The keys of the compiled comms table. */
function compiledKeys(): string[] {
  const path = join(process.cwd(), "src/content/generated/comms.json");
  const table = CommsTable.parse(JSON.parse(readFileSync(path, "utf8")));
  return table.entries.map((entry) => entry.key);
}

describe("no kill-message template exists", () => {
  it("should find none in the compiled comms table or in COMMS_SETTINGS today", () => {
    // Arrange
    const keys = compiledKeys();

    // Act
    const found = killTemplates(keys, COMMS_SETTINGS);

    // Assert: a vacuity floor, so a broken parse fails rather than passes.
    expect(keys.length).toBeGreaterThan(10);
    expect(found).toEqual([]);
  });

  it("should fail on a compiled oolite-comms-killed template, naming the todo", () => {
    // Act
    const found = killTemplates(["oolite-comms-killedTarget"], {});

    // Assert
    expect(found).toEqual([`oolite-comms-killedTarget: ${RULE}`]);
    expect(found[0]).toContain(KILL_TODO);
  });

  it("should fail on an oolite_killed* setting of any role and personality", () => {
    // Arrange
    const settings = {
      trader: { generic: { oolite_killedTarget: "oolite-comms-x" } },
    };

    // Act
    const found = killTemplates([], settings);

    // Assert
    expect(found).toEqual([`oolite_killedTarget: ${RULE}`]);
  });

  it("should pass the other comms keys", () => {
    // Act
    const found = killTemplates(
      ["oolite-comms-makeDistressCall", "killed-in-action"],
      { trader: { generic: { oolite_makeDistressCall: "x" } } },
    );

    // Assert
    expect(found).toEqual([]);
  });
});
