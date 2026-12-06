// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Tripwire: `configurationAppointGroupLeader` leaves out the leader role term
 * (`oolite_leaderRole`, `oolite-priorityai.js:4761-4765`, pin 7437f22)
 * until a script that sets it is ported. Only `oolite-policeAI.js` sets it
 * (`:41`, `:47`, `:54`), so with the trader, escort and pirate trees of
 * Phase 23.1 the cut changes nothing (todo
 * `2026-12-06-group-leader-role-parameter.md`, Phase 25).
 *
 * The guard fails, naming the todo:
 *
 * - when `TREE_IDS` gains a tree outside the set frozen here (a new role
 *   script that may set the parameter);
 * - when the literal `oolite_leaderRole` appears in code under `src/sim`, with
 *   comments stripped (the parameter is being ported).
 *
 * It keys on tree ids and tokens, so it is a tripwire, not a proof.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { listSrcFiles, withoutComments } from "./source-scan.js";
import { TREE_IDS } from "../../src/sim/ai/priority/trees.js";

const REPO_ROOT = process.cwd();

const TODO =
  ".planning/todos/pending/2026-12-06-group-leader-role-parameter.md";

/** The trees of Phase 23.1, none of whose scripts sets `oolite_leaderRole`. */
const TREES_WITHOUT_LEADER_ROLE: readonly string[] = [
  "trader",
  "trader-courier",
  "trader-smuggler",
  "escort",
  "pirate",
  "pirate-fighter",
  "pirate-freighter-local",
  "pirate-freighter-outbound",
  "pirate-freighter-home",
  "pirate-freighter-away",
  "pirate-interceptor-local",
  "pirate-interceptor-outbound",
  "pirate-interceptor-home",
  "pirate-interceptor-away",
  "pirate-aegis-raider-local",
  "pirate-aegis-raider-outbound",
  "pirate-aegis-raider-home",
  "pirate-aegis-raider-away",
];

describe("leader role tripwire (configurationAppointGroupLeader, :4761-4765)", () => {
  it("should hold only trees whose scripts never set oolite_leaderRole", () => {
    // Act
    const added = TREE_IDS.filter(
      (id) => !TREES_WITHOUT_LEADER_ROLE.includes(id),
    );

    // Assert
    expect(
      added,
      `new tree(s) ${added.join(", ")}: check whether their Oolite script sets ` +
        `oolite_leaderRole; if it does, port the role term first (${TODO})`,
    ).toEqual([]);
  });

  it("should find no oolite_leaderRole in sim code until the term is ported", () => {
    // Act
    const hits = listSrcFiles()
      .filter((path) => path.startsWith("src/sim/"))
      .filter((path) =>
        withoutComments(readFileSync(join(REPO_ROOT, path), "utf8")).includes(
          "oolite_leaderRole",
        ),
      );

    // Assert
    expect(
      hits,
      `oolite_leaderRole is being ported: finish configurationAppointGroupLeader's ` +
        `role term and close ${TODO}`,
    ).toEqual([]);
  });
});
